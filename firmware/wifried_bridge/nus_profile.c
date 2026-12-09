#include "nus_profile.h"

#include <furi.h>
#include <furi_hal_version.h>
#include <furi_ble/event_dispatcher.h>
#include <furi_ble/gatt.h>
#include <gap.h>
#include <ble/core/ble_defs.h>
#include <ble/core/ble_std.h>

#define TAG "WiFriedNus"

/* ST event codes; the SDK ships the structs but not ble_events.h. */
#define NUS_EVT_GATT_ATTRIBUTE_MODIFIED (0x0C01)
#define NUS_EVT_ATT_EXCHANGE_MTU_RESP   (0x0C05)

#define NUS_DEFAULT_ATT_MTU  (23)
#define NUS_ATT_HEADER_SIZE  (3)
#define NUS_CHAR_VALUE_MAX   (243) /* largest notification we will ever send */
#define NUS_SVC_ATTR_RECORDS (8) /* svc + RX(2) + TX(3) + spare */

/* Minimal views of the HCI packet layout the event dispatcher hands us. */
typedef struct __attribute__((packed)) {
    uint8_t type;
    uint8_t data[];
} NusHciUartPacket;

typedef struct __attribute__((packed)) {
    uint8_t evt;
    uint8_t plen;
    uint8_t data[];
} NusHciEventPacket;

typedef struct __attribute__((packed)) {
    uint16_t ecode;
    uint8_t data[];
} NusBlecoreEvent;

/* UUIDs are little-endian byte arrays, as the BLE stack expects.
 * 6E40000x-B5A3-F393-E0A9-E50E24DCCA9E */
#define NUS_UUID(x) \
    {0x9E, 0xCA, 0xDC, 0x24, 0x0E, 0xE5, 0xA9, 0xE0, 0x93, 0xF3, 0xA3, 0xB5, x, 0x00, 0x40, 0x6E}

static const Service_UUID_t nus_service_uuid = {.Service_UUID_128 = NUS_UUID(0x01)};

typedef struct {
    const uint8_t* data;
    uint16_t size;
} NusTxChunk;

static bool nus_tx_data_callback(const void* context, const uint8_t** data, uint16_t* size) {
    if(data == NULL) {
        /* Asked for the maximum value length at init time. */
        *size = NUS_CHAR_VALUE_MAX;
        return false;
    }
    const NusTxChunk* chunk = context;
    *data = chunk->data;
    *size = chunk->size;
    return false;
}

typedef enum {
    NusCharRx,
    NusCharTx,
    NusCharCount,
} NusChar;

static const BleGattCharacteristicParams nus_chars[NusCharCount] = {
    [NusCharRx] =
        {.name = "NUS RX",
         .data_prop_type = FlipperGattCharacteristicDataFixed,
         .data.fixed.length = NUS_CHAR_VALUE_MAX,
         .uuid.Char_UUID_128 = NUS_UUID(0x02),
         .uuid_type = UUID_TYPE_128,
         /* Write with response only. The stack acks before we consume the
          * bytes, so this is not real flow control: the web app must keep
          * commands short (Marauder commands are well under 2 KB). */
         .char_properties = CHAR_PROP_WRITE,
         .security_permissions = ATTR_PERMISSION_AUTHEN_WRITE,
         .gatt_evt_mask = GATT_NOTIFY_ATTRIBUTE_WRITE,
         .is_variable = CHAR_VALUE_LEN_VARIABLE},
    [NusCharTx] =
        {.name = "NUS TX",
         .data_prop_type = FlipperGattCharacteristicDataCallback,
         .data.callback.fn = nus_tx_data_callback,
         .data.callback.context = NULL,
         .uuid.Char_UUID_128 = NUS_UUID(0x03),
         .uuid_type = UUID_TYPE_128,
         .char_properties = CHAR_PROP_READ | CHAR_PROP_NOTIFY,
         .security_permissions = ATTR_PERMISSION_AUTHEN_READ,
         .gatt_evt_mask = GATT_DONT_NOTIFY_EVENTS,
         .is_variable = CHAR_VALUE_LEN_VARIABLE},
};

typedef struct {
    FuriHalBleProfileBase base; /* must be first */
    uint16_t svc_handle;
    BleGattCharacteristicInstance chars[NusCharCount];
    GapSvcEventHandler* event_handler;
    /* volatile keeps the context-then-callback store order (see setter). */
    volatile NusRxCallback rx_callback;
    void* volatile rx_context;
    volatile uint16_t att_mtu;
    volatile bool secure;
    /* Phone subscribed to TX. Cleared on disconnect, so the client must
     * subscribe again on every connection (the web app always does). */
    volatile bool notify_enabled;
} BleProfileNus;

static BleEventAckStatus nus_event_handler(void* event, void* context) {
    BleProfileNus* nus = context;
    NusHciEventPacket* event_pckt = (NusHciEventPacket*)((NusHciUartPacket*)event)->data;

    /* We only peek at link events; GAP must still handle them (NotAck). */
    if(event_pckt->evt == HCI_DISCONNECTION_COMPLETE_EVT_CODE) {
        nus->secure = false;
        nus->notify_enabled = false;
        nus->att_mtu = NUS_DEFAULT_ATT_MTU;
        return BleEventNotAck;
    }
    if(event_pckt->evt == HCI_ENCRYPTION_CHANGE_EVT_CODE) {
        hci_encryption_change_event_rp0* enc = (void*)event_pckt->data;
        nus->secure = (enc->Status == 0) && enc->Encryption_Enabled;
        return BleEventNotAck;
    }
    if(event_pckt->evt != HCI_VENDOR_SPECIFIC_DEBUG_EVT_CODE) {
        return BleEventNotAck;
    }

    NusBlecoreEvent* blecore_evt = (NusBlecoreEvent*)event_pckt->data;
    if(blecore_evt->ecode == NUS_EVT_ATT_EXCHANGE_MTU_RESP) {
        aci_att_exchange_mtu_resp_event_rp0* mtu_evt = (void*)blecore_evt->data;
        if(mtu_evt->Server_RX_MTU >= NUS_DEFAULT_ATT_MTU) {
            nus->att_mtu = mtu_evt->Server_RX_MTU;
        }
        return BleEventNotAck;
    }
    if(blecore_evt->ecode == NUS_EVT_GATT_ATTRIBUTE_MODIFIED) {
        aci_gatt_attribute_modified_event_rp0* mod = (void*)blecore_evt->data;
        /* Value handle is the declaration handle + 1. */
        if(mod->Attr_Handle == nus->chars[NusCharRx].handle + 1) {
            NusRxCallback callback = nus->rx_callback;
            if(callback && nus->secure && mod->Attr_Data_Length > 0) {
                callback(mod->Attr_Data, mod->Attr_Data_Length, nus->rx_context);
            }
            return BleEventAckFlowEnable;
        }
        /* TX's subscription descriptor (CCCD) is the declaration handle + 2. */
        if(mod->Attr_Handle == nus->chars[NusCharTx].handle + 2) {
            nus->notify_enabled = mod->Attr_Data_Length > 0 && (mod->Attr_Data[0] & 0x01);
            return BleEventAckFlowEnable;
        }
    }
    return BleEventNotAck;
}

static FuriHalBleProfileBase* nus_profile_start(FuriHalBleProfileParams params) {
    UNUSED(params);
    BleProfileNus* nus = malloc(sizeof(BleProfileNus));
    memset(nus, 0, sizeof(BleProfileNus));
    nus->base.config = ble_profile_nus;
    nus->att_mtu = NUS_DEFAULT_ATT_MTU;

    if(!ble_gatt_service_add(
           UUID_TYPE_128,
           &nus_service_uuid,
           PRIMARY_SERVICE,
           NUS_SVC_ATTR_RECORDS,
           &nus->svc_handle)) {
        FURI_LOG_E(TAG, "Failed to add NUS service");
        free(nus);
        return NULL;
    }
    for(size_t i = 0; i < NusCharCount; i++) {
        ble_gatt_characteristic_init(nus->svc_handle, &nus_chars[i], &nus->chars[i]);
        if(nus->chars[i].handle == 0) {
            /* A zero handle would make the event handler match GAP's attributes. */
            FURI_LOG_E(TAG, "Failed to add %s", nus_chars[i].name);
            for(size_t j = 0; j <= i; j++) {
                ble_gatt_characteristic_delete(nus->svc_handle, &nus->chars[j]);
            }
            ble_gatt_service_delete(nus->svc_handle);
            free(nus);
            return NULL;
        }
    }
    /* Register only once our handles are valid. */
    nus->event_handler = ble_event_dispatcher_register_svc_handler(nus_event_handler, nus);
    return &nus->base;
}

static void nus_profile_stop(FuriHalBleProfileBase* profile) {
    furi_check(profile);
    furi_check(profile->config == ble_profile_nus);
    BleProfileNus* nus = (BleProfileNus*)profile;

    ble_event_dispatcher_unregister_svc_handler(nus->event_handler);
    for(size_t i = 0; i < NusCharCount; i++) {
        ble_gatt_characteristic_delete(nus->svc_handle, &nus->chars[i]);
    }
    ble_gatt_service_delete(nus->svc_handle);
    free(nus);
}

/* Advertising is limited to 31 bytes: flags (3) + 128-bit NUS UUID (18) +
 * name (2 + 5 for "WiFry") = 28, and the stack adds ~3 bytes of its own
 * (measured: 7 chars fail with BLE_STATUS_INVALID_PARAMS, 5 work). GAP crashes
 * on any UUID type other than 16- or 128-bit, so the UUID is required. */
static const GapConfig nus_gap_template = {
    .adv_service =
        {
            .UUID_Type = UUID_TYPE_128,
            .Service_UUID_128 = NUS_UUID(0x01),
        },
    .appearance_char = 0x0080, /* generic computer */
    .bonding_mode = true,
    .pairing_method = GapPairingPinCodeVerifyYesNo,
    /* Same connection-interval window as the firmware's HID profile. */
    .conn_param =
        {
            .conn_int_min = 0x06, /* 7.5 ms */
            .conn_int_max = 0x24, /* 45 ms */
            .slave_latency = 0,
            .supervisor_timeout = 0,
        },
};

static void nus_profile_get_gap_config(GapConfig* config, FuriHalBleProfileParams params) {
    UNUSED(params);
    furi_check(config);
    memcpy(config, &nus_gap_template, sizeof(GapConfig));

    /* Use our own address so the phone keeps this pairing separate from the
     * Flipper's normal one (and from the HID remote, which uses +1). */
    memcpy(config->mac_address, furi_hal_version_get_ble_mac(), sizeof(config->mac_address));
    config->mac_address[2] += 2;

    snprintf(config->adv_name, sizeof(config->adv_name), "%cWiFry", AD_TYPE_COMPLETE_LOCAL_NAME);
}

static const FuriHalBleProfileTemplate nus_profile_callbacks = {
    .start = nus_profile_start,
    .stop = nus_profile_stop,
    .get_gap_config = nus_profile_get_gap_config,
};

const FuriHalBleProfileTemplate* const ble_profile_nus = &nus_profile_callbacks;

void ble_profile_nus_set_rx_callback(
    FuriHalBleProfileBase* profile,
    NusRxCallback callback,
    void* context) {
    furi_check(profile);
    furi_check(profile->config == ble_profile_nus);
    BleProfileNus* nus = (BleProfileNus*)profile;
    /* Clear first so the BLE thread never pairs a new callback with an old context. */
    nus->rx_callback = NULL;
    nus->rx_context = context;
    nus->rx_callback = callback;
}

size_t ble_profile_nus_tx(FuriHalBleProfileBase* profile, const uint8_t* data, size_t size) {
    furi_check(profile);
    furi_check(profile->config == ble_profile_nus);
    BleProfileNus* nus = (BleProfileNus*)profile;

    size_t sent = 0;
    /* Only send while the phone is paired and subscribed; otherwise the stack
     * would just store the value and the bytes would be silently lost. */
    while(sent < size && nus->secure && nus->notify_enabled) {
        /* Re-read the MTU each chunk: a reconnect may have changed it. */
        size_t max_chunk = MIN((size_t)(nus->att_mtu - NUS_ATT_HEADER_SIZE), (size_t)NUS_CHAR_VALUE_MAX);
        NusTxChunk chunk = {.data = data + sent, .size = MIN(size - sent, max_chunk)};
        /* Note: returns true on FAILURE. It retries ~1 s when the TX queue is full. */
        if(ble_gatt_characteristic_update(nus->svc_handle, &nus->chars[NusCharTx], &chunk)) {
            break;
        }
        sent += chunk.size;
    }
    return sent;
}
