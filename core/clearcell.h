#ifndef CLEARCELL_CORE_H
#define CLEARCELL_CORE_H

#include <stdint.h>

enum {
    CC_WATCHDOG_MS = 150,
    CC_DWELL_MS = 500,
    CC_GUARD_CLOSED = 1,
    CC_JAM_CLEAR = 2,
};

enum {
    CC_STOPPED = 0,
    CC_RUNNING = 1,
    CC_TRIPPED = 2,
};

enum {
    CC_OK = 0,
    CC_WAITING = 1,
    CC_WATCHDOG = 2,
    CC_GUARD = 3,
    CC_JAM = 4,
};

enum {
    CC_NONE = 0,
    CC_START = 1,
    CC_STOP = 2,
    CC_RESET = 3,
};

enum {
    CC_RESULT_NONE = 0,
    CC_ACCEPTED = 1,
    CC_REJECTED = 2,
};

typedef struct {
    uint32_t state;
    uint32_t health;
    uint32_t trip_reason;
    uint32_t command_result;
    uint32_t can_start;
    uint32_t can_reset;
    uint32_t motor_enabled;
    uint32_t age_ms;
    uint32_t healthy_ms;

    /* Internal history. Read the controller outputs above. */
    uint32_t last_sequence;
    uint32_t last_sensor_ms;
    uint32_t last_sensor_flags;
    uint32_t healthy_since_ms;
} CCState;

void cc_init(CCState *controller);

/* now_ms is a wrapping monotonic clock. Sequence zero omits a sensor update.
 * A nonzero sequence must move forward in the unsigned serial-number space. */
void cc_step(CCState *controller, uint32_t now_ms, uint32_t seq, uint32_t flags, uint32_t cmd);

#endif
