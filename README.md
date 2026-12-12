# 全球 PMI 看板

[打开看板](https://xiaokadjx-gif.github.io/global-pmi-dashboard/)

## 更新数据

彭博版 Excel 可直接另存为 `pmi.xlsx`，保留 `底稿_全球PMI` 工作表及中英文名称和月份列，然后按第 3 步上传。看板读取制造业、服务业及综合 PMI。

也可以使用通用模板。

1. Excel 建立名为 `PMI` 的工作表，第一行依次填入 `月份`、`经济体`、`指标`、`PMI`、`来源`、`来源链接`。每行填写一个经济体在一个月的一项指标。
2. 月份用 Excel 日期或 YYYY-MM 文本。指标填制造业、服务业或综合。PMI 填数字，来源填写发布机构或系列名，来源链接可留空。缺失月份直接省略对应行。同一经济体、月份和指标只保留一行，同一序列的历史来源口径应一致。
3. 保存为 `pmi.xlsx`。在 [data 目录](https://github.com/xiaokadjx-gif/global-pmi-dashboard/tree/main/data) 选择 Add file → Upload files，上传并提交到 main。每次上传应包含需要展示的全部历史。
4. 在 [Actions](https://github.com/xiaokadjx-gif/global-pmi-dashboard/actions) 检查发布状态。校验失败可在日志中查看对应行，线上会继续显示上一次成功发布的版本。

仓库和 Excel 上传记录公开，请仅上传允许公开分享的数据。


