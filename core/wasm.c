#include "clearcell.h"

static CCState controller;

__attribute__((export_name("cc_reset")))
void wasm_reset(void)
{
    cc_init(&controller);
}

__attribute__((export_name("cc_update")))
void wasm_update(uint32_t now_ms, uint32_t seq, uint32_t flags, uint32_t cmd)
{
    cc_step(&controller, now_ms, seq, flags, cmd);
}

#define CLEARCELL_WASM_GETTER(field) \
    __attribute__((export_name("cc_" #field))) \
    uint32_t wasm_##field(void) \
    { \
        return controller.field; \
    }

CLEARCELL_WASM_GETTER(state)
CLEARCELL_WASM_GETTER(health)
CLEARCELL_WASM_GETTER(trip_reason)
CLEARCELL_WASM_GETTER(command_result)
CLEARCELL_WASM_GETTER(can_start)
CLEARCELL_WASM_GETTER(can_reset)
CLEARCELL_WASM_GETTER(motor_enabled)
CLEARCELL_WASM_GETTER(age_ms)
CLEARCELL_WASM_GETTER(healthy_ms)
