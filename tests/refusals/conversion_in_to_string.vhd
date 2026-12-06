-- @top: conversion_in_to_string
-- @stop: 5ns
-- @kernel-refuses: unsupported: type u_unsigned
-- @ghdl: accepts
-- @purpose: A type conversion to a type the kernel knows only by name (u_unsigned, from numeric_std), as the argument
-- @purpose: of to_string: the design is legal VHDL, so not supported, not an error in the design (D83).
library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity conversion_in_to_string is
end entity;

architecture sim of conversion_in_to_string is
  signal u : unsigned(3 downto 0) := "0011";
begin
  show : process
  begin
    report to_string(u_unsigned(u));
    wait;
  end process;
end architecture;
