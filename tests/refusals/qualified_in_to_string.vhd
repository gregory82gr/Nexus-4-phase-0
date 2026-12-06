-- @top: qualified_in_to_string
-- @stop: 5ns
-- @kernel-refuses: unsupported: type bit_vector
-- @ghdl: accepts
-- @purpose: A qualified expression of a type the kernel knows only by name (bit_vector, from std.standard), as the
-- @purpose: argument of to_string: the design is legal VHDL, so not supported, not an error in the design (D83).
library ieee;
use ieee.std_logic_1164.all;

entity qualified_in_to_string is
end entity;

architecture sim of qualified_in_to_string is
begin
  show : process
  begin
    report to_string(bit_vector'("01"));
    wait;
  end process;
end architecture;
