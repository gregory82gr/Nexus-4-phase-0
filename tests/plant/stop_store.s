# A hardware stop writes nothing that no commit reports (D76, found by the book "From Signal to Guardian",
# Chapter 22). PLANT's watchdog is restarted once and then left to trip while the core stores a count, again
# and again. tools/core-check.mjs runs it with watchdogs of 40 to 48 cycles, so that the stop falls in every
# cycle of the loop, the EXEC of the store included, and requires the word in the data scratchpad to be the
# last store the commit port reported. It never ends by itself: the other checks leave it out.
  .text
  .globl _start
_start:
  li    s0, 0x20000         # the I/O page
  la    s1, buf
  li    t0, 0x5AFEC0DE      # the watchdog's key
  sw    t0, 20(s0)          # restart the watchdog, once
  li    t1, 1
1:
  sw    t1, 0(s1)           # store the count
  addi  t1, t1, 1
  j     1b
  .data
buf: .word 0
