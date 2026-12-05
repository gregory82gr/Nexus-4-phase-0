# A deadline on its boundary (D80): the rods are reported in exactly 90 cycles after the scram, on time.
# With guard_stop_91.s it pins the order of the guardian's two tests; TLC checks both against Rods.tla.
# @guard Rods.tla
# @expect none
  .data
rods:    .word 10
command: .word 10
tripped: .word 0
  .text
  .globl _start
_start:
  li    t2, 0x10000
  nx.mark 3                   # scram
  li    t0, 14
wait:
  addi  t0, t0, -1
  bnez  t0, wait
  nx.mark 4                   # rods in
  ecall
