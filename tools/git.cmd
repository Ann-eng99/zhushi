@echo off
rem 便携版 git 包装：MinGit 没进 PATH，用这个脚本调用
rem 用法：tools\git.cmd status / tools\git.cmd log --oneline
"C:\Users\Ann-Y\tools\mingit\cmd\git.exe" %*
