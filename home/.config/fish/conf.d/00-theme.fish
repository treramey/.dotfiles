# Apply the terminal theme in this Fish process without persisting generated
# color values into fish_variables.
if status is-interactive
    fish_config theme choose System
end
