#include <errno.h>
#include <inttypes.h>
#include <limits.h>
#include <signal.h>
#include <spawn.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/neutrino.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#include "clearcell.h"

enum {
    WIRE_VERSION = 1,
    REQUEST_SAMPLE = 1,
    REQUEST_COMMAND = 2,
    REQUEST_STATUS = 3,
    REQUEST_FINISH = 4,
    TRIP_ON_MESSAGE = 1,
    TRIP_ON_PULSE = 2,
    PULSE_WATCHDOG = _PULSE_CODE_MINAVAIL,
    PULSE_PERIOD_MS = 20,
    SENSOR_PERIOD_MS = 25,
    RECOVERY_SAMPLES = 26,
    DEMO_LIMIT_MS = 12000
};

typedef struct {
    uint32_t version;
    uint32_t kind;
    uint32_t sequence;
    uint32_t flags;
    uint32_t command;
} Request;

typedef struct {
    uint32_t version;
    uint32_t state;
    uint32_t health;
    uint32_t reason;
    uint32_t result;
    uint32_t motor;
    uint32_t can_reset;
    uint32_t trip_source;
} Reply;

typedef union {
    Request request;
    struct _pulse pulse;
} Incoming;

_Static_assert(sizeof(Request) == 5 * sizeof(uint32_t), "Unexpected request layout");
_Static_assert(sizeof(Reply) == 8 * sizeof(uint32_t), "Unexpected reply layout");

extern char **environ;

static const uint32_t healthy_flags = CC_GUARD_CLOSED | CC_JAM_CLEAR;

static int monotonic_ms(uint32_t *value)
{
    struct timespec time;
    if (clock_gettime(CLOCK_MONOTONIC, &time) == -1) {
        return -1;
    }
    *value = (uint32_t)((uint64_t)time.tv_sec * UINT64_C(1000)
                        + (uint64_t)time.tv_nsec / UINT64_C(1000000));
    return 0;
}

static const char *state_name(uint32_t state)
{
    switch (state) {
        case CC_STOPPED: return "STOPPED";
        case CC_RUNNING: return "RUNNING";
        case CC_TRIPPED: return "TRIPPED";
        default: return "UNKNOWN";
    }
}

static const char *health_name(uint32_t health)
{
    switch (health) {
        case CC_OK: return "healthy";
        case CC_WAITING: return "waiting";
        case CC_WATCHDOG: return "watchdog";
        case CC_GUARD: return "guard";
        case CC_JAM: return "jam";
        default: return "unknown";
    }
}

static const char *command_name(uint32_t command)
{
    switch (command) {
        case CC_START: return "START";
        case CC_STOP: return "STOP";
        case CC_RESET: return "RESET";
        default: return "-";
    }
}

static bool request_valid(const Request *request)
{
    if (request->version != WIRE_VERSION) return false;
    if (request->kind == REQUEST_SAMPLE) {
        return request->command == CC_NONE && request->sequence != 0
            && (request->flags & ~healthy_flags) == 0;
    }
    if (request->sequence != 0 || request->flags != 0) return false;
    if (request->kind == REQUEST_COMMAND) {
        return request->command == CC_START || request->command == CC_STOP || request->command == CC_RESET;
    }
    return (request->kind == REQUEST_STATUS || request->kind == REQUEST_FINISH)
        && request->command == CC_NONE;
}

static void apply_step(CCState *state, uint32_t now, const Request *request, uint32_t *trip_source)
{
    uint32_t previous_state = state->state;
    uint32_t previous_health = state->health;
    uint32_t previous_reset = state->can_reset;
    uint32_t command = request == NULL ? CC_NONE : request->command;
    uint32_t sequence = request == NULL ? 0 : request->sequence;
    uint32_t flags = request == NULL ? 0 : request->flags;

    cc_step(state, now, sequence, flags, command);
    if (previous_state != CC_TRIPPED && state->state == CC_TRIPPED) {
        *trip_source = request == NULL ? TRIP_ON_PULSE : TRIP_ON_MESSAGE;
    } else if (state->state != CC_TRIPPED) {
        *trip_source = 0;
    }

    if (previous_state != state->state || previous_health != state->health
        || previous_reset != state->can_reset || command != CC_NONE) {
        printf("[server +%04" PRIu32 "ms] %-7s %-7s motor=%" PRIu32
            " health=%s latch=%s ready_reset=%" PRIu32 " command=%s result=%s\n",
            now, request == NULL ? "PULSE" : "MESSAGE", state_name(state->state),
            state->motor_enabled, health_name(state->health),
            state->trip_reason == CC_OK ? "-" : health_name(state->trip_reason),
            state->can_reset, command_name(command), state->command_result == CC_ACCEPTED ? "accepted" :
            (state->command_result == CC_REJECTED ? "rejected" : "-"));
    }
}

static int open_timer(int connection, timer_t *timer)
{
    struct sigevent event;
    const struct itimerspec interval = {
        .it_value = { .tv_sec = 0, .tv_nsec = PULSE_PERIOD_MS * 1000000L },
        .it_interval = { .tv_sec = 0, .tv_nsec = PULSE_PERIOD_MS * 1000000L }
    };
    SIGEV_PULSE_INIT(&event, connection, SIGEV_PULSE_PRIO_INHERIT, PULSE_WATCHDOG, 0);
    if (timer_create(CLOCK_MONOTONIC, &event, timer) == -1) return -1;
    if (timer_settime(*timer, 0, &interval, NULL) == -1) {
        int error = errno;
        timer_delete(*timer);
        errno = error;
        return -1;
    }
    return 0;
}

static bool serve(int channel, pid_t peer, uint32_t epoch)
{
    CCState state;
    uint32_t trip_source = 0;
    const uint64_t receive_ns = UINT64_C(1500000000);
    cc_init(&state);

    for (;;) {
        Incoming message;
        struct _msg_info info;
        if (TimerTimeout(CLOCK_MONOTONIC, _NTO_TIMEOUT_RECEIVE, NULL, &receive_ns, NULL) == -1) {
            perror("TimerTimeout(receive)");
            return false;
        }
        rcvid_t rcvid = MsgReceive(channel, &message, sizeof(message), &info);
        if (rcvid == -1) {
            if (errno == EINTR) continue;
            perror("MsgReceive");
            return false;
        }
        uint32_t clock;
        if (monotonic_ms(&clock) == -1) {
            perror("clock_gettime");
            return false;
        }
        uint32_t now = clock - epoch;
        if (now > DEMO_LIMIT_MS) {
            fputs("ClearCell demo exceeded its time limit.\n", stderr);
            return false;
        }

        if (rcvid == 0) {
            if (message.pulse.code == PULSE_WATCHDOG) {
                apply_step(&state, now, NULL, &trip_source);
            }
            continue;
        }
        if (info.pid != peer) {
            MsgError(rcvid, EPERM);
            continue;
        }
        if (info.msglen != (int64_t)sizeof(Request) || info.srcmsglen != (int64_t)sizeof(Request)
            || info.dstmsglen != (int64_t)sizeof(Reply) || !request_valid(&message.request)) {
            MsgError(rcvid, EINVAL);
            continue;
        }

        apply_step(&state, now, &message.request, &trip_source);
        bool finish = message.request.kind == REQUEST_FINISH;
        if (finish && state.motor_enabled) {
            MsgError(rcvid, EBUSY);
            continue;
        }
        const Reply reply = {
            .version = WIRE_VERSION, .state = state.state, .health = state.health,
            .reason = state.trip_reason, .result = state.command_result, .motor = state.motor_enabled,
            .can_reset = state.can_reset, .trip_source = trip_source
        };
        if (MsgReply(rcvid, 0, &reply, sizeof(reply)) == -1) {
            perror("MsgReply");
            return false;
        }
        if (finish) return true;
    }
}

static int supervisor(const char *program)
{
    int channel = ChannelCreate(_NTO_CHF_FIXED_PRIORITY);
    if (channel == -1) {
        perror("ChannelCreate");
        return EXIT_FAILURE;
    }
    int connection = ConnectAttach(0, 0, channel, _NTO_SIDE_CHANNEL, _NTO_COF_CLOEXEC);
    if (connection == -1) {
        perror("ConnectAttach(timer)");
        ChannelDestroy(channel);
        return EXIT_FAILURE;
    }
    timer_t timer;
    uint32_t epoch;
    if (monotonic_ms(&epoch) == -1 || open_timer(connection, &timer) == -1) {
        perror("Initialize watchdog timer");
        ConnectDetach(connection);
        ChannelDestroy(channel);
        return EXIT_FAILURE;
    }

    char owner[32];
    char chid[32];
    snprintf(owner, sizeof(owner), "%jd", (intmax_t)getpid());
    snprintf(chid, sizeof(chid), "%d", channel);
    char *const arguments[] = { (char *)program, "worker", owner, chid, NULL };
    pid_t peer;
    int spawn_error = posix_spawnp(&peer, program, NULL, NULL, arguments, environ);
    bool passed = false;
    if (spawn_error != 0) {
        errno = spawn_error;
        perror("posix_spawnp(sensor)");
    } else {
        printf("[server] QNX watchdog period %dms | supervisor=%s | sensor=%jd\n",
            PULSE_PERIOD_MS, owner, (intmax_t)peer);
        bool finished = serve(channel, peer, epoch);
        if (!finished) kill(peer, SIGKILL);
        int status = 0;
        pid_t waited;
        do {
            waited = waitpid(peer, &status, 0);
        } while (waited == -1 && errno == EINTR);
        passed = finished && waited == peer && WIFEXITED(status) && WEXITSTATUS(status) == EXIT_SUCCESS;
    }

    timer_delete(timer);
    ConnectDetach(connection);
    ChannelDestroy(channel);
    puts(passed ? "CLEARCELL DEMO PASS" : "CLEARCELL DEMO FAILED");
    return passed ? EXIT_SUCCESS : EXIT_FAILURE;
}

static bool exchange(int connection, uint32_t kind, uint32_t seq, uint32_t flags, uint32_t command, Reply *reply)
{
    const Request request = { WIRE_VERSION, kind, seq, flags, command };
    const uint64_t send_ns = UINT64_C(600000000);
    memset(reply, 0, sizeof(*reply));
    if (TimerTimeout(CLOCK_MONOTONIC, _NTO_TIMEOUT_SEND | _NTO_TIMEOUT_REPLY, NULL, &send_ns, NULL) == -1) {
        perror("TimerTimeout(send/reply)");
        return false;
    }
    if (MsgSend(connection, &request, sizeof(request), reply, sizeof(*reply)) == -1) {
        perror("MsgSend(sensor)");
        return false;
    }
    if (reply->version != WIRE_VERSION) {
        fputs("Unexpected or incomplete ClearCell response.\n", stderr);
        return false;
    }
    return true;
}

static bool delay_ms(unsigned ms)
{
    struct timespec remaining = { .tv_sec = (time_t)(ms / 1000), .tv_nsec = (long)(ms % 1000) * 1000000L };
    while (nanosleep(&remaining, &remaining) == -1) {
        if (errno != EINTR) {
            perror("nanosleep");
            return false;
        }
    }
    return true;
}

static bool keep_healthy(int connection, uint32_t *sequence, unsigned count)
{
    Reply reply;
    for (unsigned i = 0; i < count; ++i) {
        if (!exchange(connection, REQUEST_SAMPLE, ++*sequence, healthy_flags, CC_NONE, &reply)
            || !delay_ms(SENSOR_PERIOD_MS)) return false;
    }
    return true;
}

static bool expect_condition(bool condition, const char *description)
{
    fprintf(condition ? stdout : stderr, "[demo] %s %s\n", condition ? "OK" : "FAILED", description);
    return condition;
}

static bool command_matches(int connection, uint32_t command, uint32_t result, uint32_t state, const char *label)
{
    Reply reply;
    return exchange(connection, REQUEST_COMMAND, 0, 0, command, &reply)
        && expect_condition(reply.result == result && reply.state == state
                            && reply.motor == (uint32_t)(state == CC_RUNNING), label);
}

static bool run_scenario(int connection)
{
    uint32_t sequence = 0;
    Reply reply;
    if (!keep_healthy(connection, &sequence, RECOVERY_SAMPLES)
        || !command_matches(connection, CC_START, CC_ACCEPTED, CC_RUNNING, "START enables simulated motion")
        || !keep_healthy(connection, &sequence, 8)) return false;

    puts("[demo] Simulating a sensor blackout with no requests on the channel.");
    if (!delay_ms(400) || !exchange(connection, REQUEST_STATUS, 0, 0, CC_NONE, &reply)
        || !expect_condition(reply.state == CC_TRIPPED && reply.motor == 0 && reply.reason == CC_WATCHDOG
                            && reply.trip_source == TRIP_ON_PULSE, "timer pulse latched the watchdog trip")
        || !command_matches(connection, CC_START, CC_REJECTED, CC_TRIPPED, "START is rejected while latched")
        || !keep_healthy(connection, &sequence, 1)
        || !command_matches(connection, CC_RESET, CC_REJECTED, CC_TRIPPED, "a single fresh frame cannot reset the latch")
        || !keep_healthy(connection, &sequence, RECOVERY_SAMPLES)
        || !exchange(connection, REQUEST_STATUS, 0, 0, CC_NONE, &reply)
        || !expect_condition(reply.can_reset && reply.state == CC_TRIPPED && reply.motor == 0,
                            "restored inputs allow reset while motion stays disabled")
        || !command_matches(connection, CC_RESET, CC_ACCEPTED, CC_STOPPED, "RESET clears the latch without enabling motion")
        || !command_matches(connection, CC_START, CC_ACCEPTED, CC_RUNNING, "a separate START resumes motion")
        || !command_matches(connection, CC_STOP, CC_ACCEPTED, CC_STOPPED, "an operator STOP disables motion")
        || !command_matches(connection, CC_START, CC_ACCEPTED, CC_RUNNING, "START resumes after an operator stop")) return false;

    if (!exchange(connection, REQUEST_SAMPLE, ++sequence, CC_JAM_CLEAR, CC_NONE, &reply)
        || !expect_condition(reply.state == CC_TRIPPED && reply.motor == 0 && reply.reason == CC_GUARD
                            && reply.trip_source == TRIP_ON_MESSAGE, "an open guard trips on the sensor message")
        || !keep_healthy(connection, &sequence, RECOVERY_SAMPLES)
        || !command_matches(connection, CC_RESET, CC_ACCEPTED, CC_STOPPED, "guard recovery permits explicit reset")
        || !command_matches(connection, CC_START, CC_ACCEPTED, CC_RUNNING, "START resumes after guard recovery")
        || !exchange(connection, REQUEST_SAMPLE, ++sequence, CC_GUARD_CLOSED, CC_NONE, &reply)
        || !expect_condition(reply.state == CC_TRIPPED && reply.motor == 0 && reply.reason == CC_JAM,
                            "a jam also latches a safe stop")) return false;

    return exchange(connection, REQUEST_FINISH, 0, 0, CC_NONE, &reply);
}

static long parse_id(const char *text, long minimum)
{
    char *end;
    errno = 0;
    long number = strtol(text, &end, 10);
    return errno == 0 && end != text && *end == '\0' && number >= minimum && number <= INT_MAX ? number : -1;
}

int main(int argc, char *argv[])
{
    setvbuf(stdout, NULL, _IOLBF, 0);
    if (argc == 2 && strcmp(argv[1], "demo") == 0) return supervisor(argv[0]);
    if (argc == 4 && strcmp(argv[1], "worker") == 0) {
        long owner = parse_id(argv[2], 1);
        long channel = parse_id(argv[3], 0);
        if (owner == -1 || channel == -1) return EXIT_FAILURE;
        int connection = ConnectAttach(0, (pid_t)owner, (int)channel, _NTO_SIDE_CHANNEL, _NTO_COF_CLOEXEC);
        if (connection == -1) {
            perror("ConnectAttach(sensor)");
            return EXIT_FAILURE;
        }
        bool passed = run_scenario(connection);
        ConnectDetach(connection);
        return passed ? EXIT_SUCCESS : EXIT_FAILURE;
    }
    fprintf(stderr, "Usage: %s demo\n", argv[0]);
    return EXIT_FAILURE;
}
