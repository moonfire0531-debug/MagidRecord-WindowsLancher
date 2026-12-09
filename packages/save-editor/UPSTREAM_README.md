# 游戏内存档编辑器
移动端核心的可编辑源是本目录的 magiasave/*.py。前端直接使用同一仓库 offline/save-editor/static/；不要在另一份桌面分支修改后，再手工覆盖 APK 的整个目录。
仓库根目录运行 python tools/sync_mobile_editor.py --write，随后运行 python tools/sync_mobile_editor.py 校验；把改动的源、打包用 core.zip、前端及测试放在同一提交。APK 装配会先检查，不接受过期的 Python 核心。ZIP 内资源与许可证按原样继承。上游出处与许可证见 ../save-editor/NOTICE.txt。
