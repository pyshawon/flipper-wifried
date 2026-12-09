#pragma once

#include <furi_ble/profile_interface.h>

#ifdef __cplusplus
extern "C" {
#endif

/* A BLE profile exposing the Nordic UART Service (NUS).
 *
 * The phone writes commands to the RX characteristic and receives board
 * output as notifications on the TX characteristic. Writes need a PIN-paired
 * link (enforced by the BLE stack), and we only send output once the link is
 * encrypted, so nearby unpaired devices can neither drive nor read the board.
 *
 * We use our own profile instead of the firmware's built-in serial profile
 * because the Bt service hands every serial-profile connection to its RPC
 * handler, which would swallow our data. */

/* Called from the BLE thread with bytes the phone wrote. Keep it short. */
typedef void (*NusRxCallback)(const uint8_t* data, uint16_t size, void* context);

extern const FuriHalBleProfileTemplate* const ble_profile_nus;

void ble_profile_nus_set_rx_callback(
    FuriHalBleProfileBase* profile,
    NusRxCallback callback,
    void* context);

/* Sends bytes to the phone as notifications, split to fit the negotiated MTU.
 * Returns how many bytes were sent; less than size if the phone is not paired
 * and subscribed, or the BLE stack rejected a chunk. */
size_t ble_profile_nus_tx(FuriHalBleProfileBase* profile, const uint8_t* data, size_t size);

#ifdef __cplusplus
}
#endif
