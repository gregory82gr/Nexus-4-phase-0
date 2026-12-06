-- @top: function_in_to_string
-- @stop: 5ns
-- @kernel-refuses: unsupported: function rotate_left
-- @ghdl: accepts
-- @purpose: rotate_left is in numeric_std but not in the kernel. As the argument of to_string, the kernel asked for its
-- @purpose: type and, not knowing the function, said the design was wrong ("cannot tell the type of argument 1").
-- @purpose: The design is legal VHDL: not supported (D83).
library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity function_in_to_string is
end entity;

architecture sim of function_in_to_string is
  signal u : unsigned(3 downto 0) := "0011";
begin
  show : process
  begin
    report to_string(rotate_left(u, 1));
    wait;
  end process;
end architecture;
