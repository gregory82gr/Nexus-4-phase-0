# A deadline on its boundary (D80): the rods are reported in 91 cycles after the scram, one cycle late. The
# guardian tests the limit before the stop, as Within(t, n) says, so it latches the deadline in the cycle that
# reports the stop. With guard_stop_90.s it pins the order of the two tests; TLC checks both against Rods.tla.
# @guard Rods.tla
# @expect 11
  .data
rods:    .word 10
command: .word 10
tripped: .word 0
  .text
  .globl _start
_start:
  li    t2, 0x10000
  nx.mark 3                   # scram
  li    t0, 13
wait:
  addi  t0, t0, -1
  bnez  t0, wait
  lw    t1, 0(t2)             # 4 cycles
  nop                         # 3 cycles
  nx.mark 4                   # rods in
  ecall
