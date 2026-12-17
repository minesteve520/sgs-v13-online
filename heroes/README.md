# heroes · 自定义武将

把武将 JSON 放在本目录，游戏启动时会自动载入。

- 文件名以 `_` 开头会被忽略，适合放模板/备份。
- `_示例_星火.json` 是模板；复制一份改名为 `星火.json` 即可启用。
- 武将格式与「武将工坊」导出格式一致。
- 武将名不能与内置武将重复。
- 联机时，房主载入的武将会同步给朋友。

最小示例：

```json
{
  "name": "星火",
  "title": "模板武将",
  "kingdom": "群",
  "gender": "female",
  "hp": 4,
  "portrait": "星",
  "globals": [],
  "skills": [{
    "name": "星火",
    "desc": "当你的回合开始时，摸一张牌。",
    "kind": "触发",
    "blocks": [{
      "type": "hat_turn_start",
      "fields": {},
      "bodies": { "body": [{ "type": "act_draw", "fields": { "num": "1" } }] }
    }]
  }]
}
```

积木字段请参考游戏内工坊「查看代码」或工坊导出的 JSON。
