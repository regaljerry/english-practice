# 词汇练习

适用于 iPhone 的静态 PWA。每组 100 题，选择后立即显示对错及正确答案，结束后给出百分制成绩和错题。
答题页面会尽量适配屏幕高度；当设备屏幕较小、横屏或题目文字过长时，可继续滚动查看完整内容。

- **随机模式**：按连续答对次数加权抽题。答错后连续次数清零；连续答对 3 次或以上的权重为 0.1，生词和答错词为 3，中间状态分别为 1 和 0.6。每轮在当前词库中不放回抽样，词库不足 100 条时重新抽样，直到出满 100 题。
- **顺序模式**：按书中顺序出题，每个词库选择独立记住位置，答过的题目会推进位置；到末尾后从头循环，保持每组 100 题。
- **词库范围**：全部、第一单元统一考试词库、第二单元标准三级词汇、第三单元基本要求词库、第四单元教材词库和错题集。第四单元可以进一步选择六年级上、下，七年级上、下或八年级上、下。
- **首字母筛选**：选择全部词库或第一至第三单元时，可选择全部或 A–Z 开头的词条；随机和顺序模式均可使用。顺序模式分别记住每个词库与首字母组合的位置；不足 100 条时循环出题，没有词条时不能开始练习。
- **错题集**：答错后自动记录该词条，答对不会自动移出；在错题集练习时，可点击当前题目的“移出错题集”按钮手动移出，之后再次答错会重新加入。同名但编号不同的词条分别记录。错题集不足 100 条时按所选模式循环，本组题目开始后保持不变，因此移出的词条仍可能在本组剩余题目中出现。错题集为空时不能开始错题练习。
- **未完成的题组**：选择与当前题组相同的词库、首字母和模式时可继续练习；更改选择后，开始新练习会先确认是否放弃当前题组，已保存的学习记录不受影响。

`words.json` 保留每个章节的原始编号和顺序：第一单元 1785 个单词及 347 个词组；第二单元 272 条；第三单元 128 条；第四单元六个学期依次为 39、60、66、81、85、77 条，共 2940 条。不同单元中的同名词条保留为不同条目；答题熟悉度沿用原应用，按词头共享。

`verb.json` 单独保存附录不规则动词表（PDF 第 390–394 页，书中第 383–387 页）的 114 条记录，包括情态动词和助动词；它目前未接入应用练习。数据保留原表的分类、变形、标星和含义备注。音标使用同一份美式词典，多读音需结合时态选择，未匹配的形式留空。

**音标来源：**音标采用 [ipa-dict 美式数据](https://github.com/open-dict-data/ipa-dict)，由 CMU Pronouncing Dictionary 衍生。按词头精确匹配，未匹配的词条留空，不再使用 PDF 识别出的音标；词组不会通过拼接单词音标猜测。词典中的多种读音全部保留，可能对应不同词性、词义或时态，请按具体用法选择。词典也可能包含错误或不常见发音。数据和许可声明见 `THIRD_PARTY_NOTICES.txt`。

**词头、词性和释义仍需校对。** 虽然编号已逐项核对，这些内容仍是从 PDF 文字层自动提取的候选数据。四个选项取自其他词条，近义词和多义词可能造成歧义。请结合词条显示的 PDF 页码校对。附录及另一份扫描版新增 130 词表未纳入。

## 费用与许可

应用运行时不使用付费 API、订阅或第三方在线词典服务；词库随应用发布，学习记录保存在本机。音标来自可免费使用的开源词典，发布时须保留 `THIRD_PARTY_NOTICES.txt`。

使用 GitHub Free 部署时需使用公开仓库及 GitHub Pages 默认域名，受 [GitHub Pages 使用限制](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)约束。自行购买域名或使用其他付费服务不属于本项目要求。

本地重新提取 PDF 使用的 PyMuPDF 提供免费的 AGPL 开源许可及商业许可；采用免费版本需遵守 [AGPL 条款](https://pymupdf.readthedocs.io/en/latest/about.html#license-and-copyright)。原始手册及其提取内容的公开发布权利仍需单独确认。

## 本地预览

在项目目录运行：

```powershell
.\.venv\Scripts\python.exe -m http.server 8000
```

使用浏览器打开 `http://localhost:8000/`。不要直接双击 HTML；离线功能需要 HTTPS 或 localhost。答题记录和未完成的题目保存在当前浏览器的 localStorage，清除网站数据或更换设备会丢失记录，不会同步到其他设备。
错题集从此功能启用后的答题开始记录，旧版未保存的历史错题无法恢复。

## GitHub Pages

1. 确认对公开发布词库拥有必要授权。原始 PDF 和本地 `.venv` 已被 `.gitignore` 排除；公开发布提取出的词库也应先确认权利。
2. 将项目文件提交到自己的 GitHub 仓库。在 **Settings → Pages → Build and deployment** 选择 **Deploy from a branch**，选择部署分支及 `/ (root)`，保存。
3. 等待部署完成，使用 Pages 提供的 HTTPS 地址访问。应用使用相对路径，支持仓库子路径。
4. 在 iPhone 的 Safari 打开页面，点击分享 → **添加到主屏幕**。首次联网打开并等待资源加载完成后，后续可离线使用；iOS 可能在存储空间不足时清除缓存。

更新应用资源或词库时，请同时修改 `sw.js` 中的 `CACHE` 版本。联网后新版本会自动接管缓存；页面提示更新时点击“更新”，或重新打开应用。更新不会主动清除学习记录。升级到支持此提示的版本之前，可能需要先关闭并重新打开应用。
如果更新了主屏幕图标，iOS 可能保留旧图标：部署完成后，可用 Safari 重新打开页面，将旧图标从主屏幕移除，再重新添加。移除主屏幕应用可能同时删除本地练习记录，请先确认能接受记录丢失。

## 重新提取候选词库

提取工具需要 Python 和 PyMuPDF。创建或使用本地 `.venv`，例如：

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install PyMuPDF
.\.venv\Scripts\python.exe .\tools\extract.py
```

工具读取 `English` 目录下以 `1` 开头的 PDF，生成 `words.json` 和本地忽略的 `extraction-skipped.json`，并从 `data/pronunciations.json` 恢复匹配到的词典音标。它不会识别图片型 PDF，也不会自动验证释义；重新运行会覆盖已人工修改的 `words.json`。

需要重新匹配音标时，可先将 [en_US.txt](https://raw.githubusercontent.com/open-dict-data/ipa-dict/master/data/en_US.txt) 下载到本地，然后运行：

```powershell
.\.venv\Scripts\python.exe .\tools\import_pronunciations.py 本地词典文件路径
```

词典数据仅在本地匹配，不上传词表。此次使用的数据 SHA-256 为 `2AF6F154A5C363275F052D1F85ACEDEF38ED185CA9745AA4314BE77F6B70DE67`。重新匹配会覆盖现有音标和 `data/pronunciations.json`，不改动词头、释义或其他字段。

运行测试：`node --test .\tests\quiz.test.js .\tests\app.test.js` 和 `.\.venv\Scripts\python.exe -m unittest discover -s .\tests -p test_extract.py`。
