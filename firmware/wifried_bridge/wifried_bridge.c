/* WiFried Bridge: a Bluetooth <-> UART bridge for the Flipper-WiFried web app.
 *
 *   phone (Web Bluetooth) <--BLE NUS--> Flipper <--UART 115200, pins 13/14--> Marauder board
 *
 * Bytes are passed through unchanged; all command logic lives in the web app.
 * Each direction has its own thread so a slow phone never delays commands. */

#include <furi.h>
#include <furi_hal.h>
#include <furi_hal_serial.h>
#include <furi_hal_serial_control.h>
#include <gui/gui.h>
#include <gui/elements.h>
#include <bt/bt_service/bt.h>
#include <expansion/expansion.h>
#include <storage/storage.h>

#include "nus_profile.h"

#define TAG "WiFried"

#define UART_BAUD          (115200)
#define TO_PHONE_BUF_SIZE  (8192) /* ~0.7 s of board output at 115200 baud */
#define TO_BOARD_BUF_SIZE  (2048)
#define IO_CHUNK           (243)
#define WORKER_STACK       (2048)
#define BT_KEYS_PATH       APP_DATA_PATH(".bt_keys")
#define REDRAW_PERIOD_MS   (250)
#define WORKER_FLAG_DATA   (1 << 0)
#define WORKER_FLAG_STOP   (1 << 1)
#define WORKER_FLAG_HALT   (1 << 2) /* phone went away: stop the board */

typedef struct {
    Gui* gui;
    ViewPort* view_port;
    FuriMessageQueue* input_queue;

    Bt* bt;
    FuriHalBleProfileBase* profile;
    Expansion* expansion;
    FuriHalSerialHandle* serial;
    bool otg_enabled_by_us;
    bool uart_rx_started;
    const char* error; /* shown instead of the status screen when set */

    FuriStreamBuffer* to_phone; /* filled by the UART ISR */
    FuriStreamBuffer* to_board; /* filled by the BLE thread */
    FuriThread* to_phone_worker;
    FuriThread* to_board_worker;
    uint8_t to_phone_chunk[IO_CHUNK];
    uint8_t to_board_chunk[IO_CHUNK];

    volatile BtStatus bt_status;
    uint32_t start_tick; /* to notice when no status ever arrives (BT off) */
    uint32_t bytes_to_phone; /* updated with __atomic_* from several contexts */
    uint32_t bytes_to_board;
    uint32_t bytes_dropped;
} WiFriedApp;

static void counter_add(uint32_t* counter, uint32_t amount) {
    __atomic_fetch_add(counter, amount, __ATOMIC_RELAXED);
}

static uint32_t counter_get(uint32_t* counter) {
    return __atomic_load_n(counter, __ATOMIC_RELAXED);
}

static void wake(FuriThread* thread) {
    furi_thread_flags_set(furi_thread_get_id(thread), WORKER_FLAG_DATA);
}

/* ---------- data path ---------- */

static void uart_rx_callback(FuriHalSerialHandle* handle, FuriHalSerialRxEvent event, void* ctx) {
    WiFriedApp* app = ctx;
    if(event & FuriHalSerialRxEventData) {
        while(furi_hal_serial_async_rx_available(handle)) {
            uint8_t byte = furi_hal_serial_async_rx(handle);
            if(furi_stream_buffer_send(app->to_phone, &byte, 1, 0) != 1) {
                counter_add(&app->bytes_dropped, 1);
            }
        }
        wake(app->to_phone_worker);
    }
}

static void ble_rx_callback(const uint8_t* data, uint16_t size, void* ctx) {
    WiFriedApp* app = ctx;
    /* All or nothing: half a write would splice one command onto the next.
     * This callback is the only writer, so the space check can't go stale. */
    if(furi_stream_buffer_spaces_available(app->to_board) < size) {
        counter_add(&app->bytes_dropped, size);
        return;
    }
    furi_stream_buffer_send(app->to_board, data, size, 0);
    wake(app->to_board_worker);
}

/* Waits up to 100 ms for work; returns the flags that woke the worker (0 on timeout). */
static uint32_t worker_wait(void) {
    uint32_t flags = furi_thread_flags_wait(
        WORKER_FLAG_DATA | WORKER_FLAG_STOP | WORKER_FLAG_HALT, FuriFlagWaitAny, 100);
    return (flags & FuriFlagError) ? 0 : flags;
}

/* The leading newline ends any half-sent command first. */
static const char STOP_BOARD[] = "\nstopscan\n";

static void halt_board(WiFriedApp* app) {
    furi_hal_serial_tx(app->serial, (const uint8_t*)STOP_BOARD, sizeof(STOP_BOARD) - 1);
    /* tx returns once the bytes are queued in the UART; wait until they are on
     * the wire, or a deinit right after would cut "stopscan" short. */
    furi_hal_serial_tx_wait_complete(app->serial);
}

static int32_t to_board_worker(void* ctx) {
    WiFriedApp* app = ctx;
    uint32_t flags;
    while(!((flags = worker_wait()) & WORKER_FLAG_STOP)) {
        size_t n;
        while((n = furi_stream_buffer_receive(
                   app->to_board, app->to_board_chunk, IO_CHUNK, 0)) > 0) {
            furi_hal_serial_tx(app->serial, app->to_board_chunk, n);
            counter_add(&app->bytes_to_board, n);
        }
        /* Nobody is watching any more, so don't leave a scan or attack running. */
        if(flags & WORKER_FLAG_HALT) halt_board(app);
    }
    return 0;
}

static int32_t to_phone_worker(void* ctx) {
    WiFriedApp* app = ctx;
    while(!(worker_wait() & WORKER_FLAG_STOP)) {
        size_t n;
        while((n = furi_stream_buffer_receive(
                   app->to_phone, app->to_phone_chunk, IO_CHUNK, 0)) > 0) {
            /* Sends nothing unless a phone is paired and subscribed; the
             * rest is dropped rather than queued. */
            size_t sent = ble_profile_nus_tx(app->profile, app->to_phone_chunk, n);
            counter_add(&app->bytes_to_phone, sent);
            counter_add(&app->bytes_dropped, n - sent);
            /* Each send can retry ~1 s on a stalled link: don't make Back wait on all of it. */
            if(furi_thread_flags_get() & WORKER_FLAG_STOP) break;
        }
    }
    return 0;
}

static void stop_worker(FuriThread* thread) {
    if(!thread) return;
    furi_thread_flags_set(furi_thread_get_id(thread), WORKER_FLAG_STOP);
    furi_thread_join(thread);
    furi_thread_free(thread);
}

/* ---------- UI ---------- */

static void bt_status_callback(BtStatus status, void* ctx) {
    WiFriedApp* app = ctx;
    if(app->bt_status == BtStatusConnected && status != BtStatusConnected) {
        furi_thread_flags_set(furi_thread_get_id(app->to_board_worker), WORKER_FLAG_HALT);
    }
    app->bt_status = status;
    view_port_update(app->view_port);
}

static const char* status_text(WiFriedApp* app) {
    switch(app->bt_status) {
    case BtStatusConnected:
        /* The Bt service reports Connected only after pairing completes. */
        return "Phone connected";
    case BtStatusAdvertising:
        return "Waiting for phone...";
    case BtStatusOff:
        return "Turn on Bluetooth";
    default:
        /* With Bluetooth disabled in Settings no status event ever comes. */
        return furi_get_tick() - app->start_tick > furi_ms_to_ticks(3000) ?
                   "Bluetooth off? Check Settings" :
                   "Starting Bluetooth...";
    }
}

static void draw_callback(Canvas* canvas, void* ctx) {
    WiFriedApp* app = ctx;
    canvas_clear(canvas);
    canvas_set_font(canvas, FontPrimary);
    canvas_draw_str(canvas, 2, 11, "WiFried Bridge");
    canvas_set_font(canvas, FontSecondary);

    if(app->error) {
        elements_multiline_text(canvas, 2, 26, app->error);
    } else {
        canvas_draw_str(canvas, 2, 24, status_text(app));
        canvas_draw_str(canvas, 2, 35, "Connect to: WiFry");

        char line[32];
        snprintf(
            line,
            sizeof(line),
            "Out %lu  In %lu",
            (unsigned long)counter_get(&app->bytes_to_phone),
            (unsigned long)counter_get(&app->bytes_to_board));
        canvas_draw_str(canvas, 2, 46, line);
        uint32_t dropped = counter_get(&app->bytes_dropped);
        if(dropped) {
            snprintf(line, sizeof(line), "Dropped %lu", (unsigned long)dropped);
            canvas_draw_str(canvas, 2, 56, line);
        }
    }
    canvas_draw_str_aligned(canvas, 126, 63, AlignRight, AlignBottom, "Back: exit");
}

static void input_callback(InputEvent* event, void* ctx) {
    WiFriedApp* app = ctx;
    furi_message_queue_put(app->input_queue, event, 0);
}

/* ---------- lifecycle ---------- */

static bool app_start_ble(WiFriedApp* app) {
    app->bt = furi_record_open(RECORD_BT);
    bt_disconnect(app->bt);
    furi_delay_ms(200); /* let the 2nd core finish writing pairing data */

    /* The Bt service saves pairing keys here but won't create the folder,
     * so without this every connection would need a fresh PIN pairing. */
    Storage* storage = furi_record_open(RECORD_STORAGE);
    storage_simply_mkdir(storage, APP_DATA_PATH(""));
    furi_record_close(RECORD_STORAGE);

    bt_keys_storage_set_storage_path(app->bt, BT_KEYS_PATH);
    /* Register first so we see the status event the profile start emits. */
    bt_set_status_changed_callback(app->bt, bt_status_callback, app);
    app->profile = bt_profile_start(app->bt, ble_profile_nus, NULL);
    if(!app->profile) {
        FURI_LOG_E(TAG, "Failed to start BLE profile");
        bt_set_status_changed_callback(app->bt, NULL, NULL);
        bt_keys_storage_set_default_path(app->bt);
        furi_check(bt_profile_restore_default(app->bt));
        furi_record_close(RECORD_BT);
        app->bt = NULL;
        return false;
    }
    ble_profile_nus_set_rx_callback(app->profile, ble_rx_callback, app);
    app->start_tick = furi_get_tick(); /* radio restart is done; time BT-off from here */
    return true;
}

static void app_stop_ble(WiFriedApp* app) {
    if(!app->bt) return;
    bt_set_status_changed_callback(app->bt, NULL, NULL);
    bt_disconnect(app->bt);
    furi_delay_ms(200);
    bt_keys_storage_set_default_path(app->bt);
    furi_check(bt_profile_restore_default(app->bt));
    furi_record_close(RECORD_BT);
    app->bt = NULL;
    app->profile = NULL;
}

static bool app_start_bridge(WiFriedApp* app) {
    app->serial = furi_hal_serial_control_acquire(FuriHalSerialIdUsart);
    if(!app->serial) {
        app->error = "GPIO UART is busy.\nSet Settings > System >\nLog Device to None.";
        return false;
    }
    furi_hal_serial_init(app->serial, UART_BAUD);

    app->to_board_worker =
        furi_thread_alloc_ex("WiFriedToBoard", WORKER_STACK, to_board_worker, app);
    app->to_phone_worker =
        furi_thread_alloc_ex("WiFriedToPhone", WORKER_STACK, to_phone_worker, app);
    furi_thread_start(app->to_board_worker);
    furi_thread_start(app->to_phone_worker);

    if(!app_start_ble(app)) {
        app->error = "Bluetooth failed to start.\nRestart the Flipper\nand try again.";
        return false;
    }
    furi_hal_serial_async_rx_start(app->serial, uart_rx_callback, app, false);
    app->uart_rx_started = true;
    return true;
}

/* Reverse order, so nothing runs against a freed resource:
 * UART ISR -> to-phone worker (uses the profile) -> BLE (feeds to-board) -> to-board worker. */
static void app_stop_bridge(WiFriedApp* app) {
    if(!app->serial) return;
    if(app->uart_rx_started) furi_hal_serial_async_rx_stop(app->serial);
    stop_worker(app->to_phone_worker);
    app_stop_ble(app);
    stop_worker(app->to_board_worker);
    halt_board(app); /* leaving the app also ends whatever the board was doing */
    furi_hal_serial_deinit(app->serial);
    furi_hal_serial_control_release(app->serial);
}

int32_t wifried_bridge_app(void* p) {
    UNUSED(p);
    WiFriedApp* app = malloc(sizeof(WiFriedApp));
    memset(app, 0, sizeof(WiFriedApp));
    app->bt_status = BtStatusUnavailable;

    app->to_phone = furi_stream_buffer_alloc(TO_PHONE_BUF_SIZE, 1);
    app->to_board = furi_stream_buffer_alloc(TO_BOARD_BUF_SIZE, 1);
    app->input_queue = furi_message_queue_alloc(8, sizeof(InputEvent));

    app->view_port = view_port_alloc();
    view_port_draw_callback_set(app->view_port, draw_callback, app);
    view_port_input_callback_set(app->view_port, input_callback, app);
    app->gui = furi_record_open(RECORD_GUI);
    app->start_tick = furi_get_tick(); /* so startup reads "Starting", not "BT off?" */
    gui_add_view_port(app->gui, app->view_port, GuiLayerFullscreen);

    /* The expansion-module service also listens on pins 13/14. */
    app->expansion = furi_record_open(RECORD_EXPANSION);
    expansion_disable(app->expansion);

    /* Board is powered from pin 1 (5 V); turn it on unless USB already does. */
    if(!furi_hal_power_is_otg_enabled()) {
        app->otg_enabled_by_us = furi_hal_power_enable_otg();
    }

    app_start_bridge(app); /* on failure app->error is set and shown */

    InputEvent event;
    while(true) {
        if(furi_message_queue_get(app->input_queue, &event, REDRAW_PERIOD_MS) == FuriStatusOk &&
           event.type == InputTypeShort && event.key == InputKeyBack) {
            break;
        }
        view_port_update(app->view_port);
    }

    /* Hide the screen first, so nothing draws while the bridge is torn down. */
    gui_remove_view_port(app->gui, app->view_port);
    furi_record_close(RECORD_GUI);

    app_stop_bridge(app);
    if(app->otg_enabled_by_us) furi_hal_power_disable_otg();
    expansion_enable(app->expansion);
    furi_record_close(RECORD_EXPANSION);

    view_port_free(app->view_port);
    furi_message_queue_free(app->input_queue);
    furi_stream_buffer_free(app->to_phone);
    furi_stream_buffer_free(app->to_board);
    free(app);
    return 0;
}
