QCC ?= qcc
QNX_TARGET ?= gcc_ntox86_64
CFLAGS ?= -O2 -Wall -Wextra -Wpedantic

clearcell-qnx: clearcell-qnx.c ../core/clearcell.c ../core/clearcell.h
	$(QCC) -V$(QNX_TARGET) -std=c11 -D_QNX_SOURCE -I../core $(CPPFLAGS) $(CFLAGS) clearcell-qnx.c ../core/clearcell.c $(LDFLAGS) -o $@

.PHONY: clean
clean:
	rm -f clearcell-qnx
