# Экспорт `task manager.fig` скриптом (без Figma Desktop)

Конвейер регенерирует бинарный макет `../../task manager.fig` из того же
источника, что и плагин `figma/plugin/code.js`: плагин запускается на моке
Figma Plugin API, макетный движок считает auto-layout (hug/fixed оси,
stretch/grow, wrap, переносы текста по метрикам Inter), сцена сериализуется
в Kiwi-формат `.fig` (magic `fig-kiwi`, схема из текущего файла, сообщение
сжимается zstd level 3) и упаковывается в ZIP вместе с миниатюрой и meta.json.

Требования: Node.js 22+ (zstd в zlib), Python 3 с fonttools + brotli + pillow.

```bash
cd figma/export
npm install                 # kiwi-schema, openfig-core, fflate
npm run metrics             # (один раз) inter-metrics.json из woff2 приложения
npm run build               # scene.json -> canvas-new.fig -> thumbnail -> ../../task manager.fig
npm run render              # (опционально) PNG-рендер всех экранов в render/ для проверки
```

| Файл | Назначение |
|---|---|
| `figma-mock.js` | Мок Figma Plugin API + движок auto-layout (hug/fixed, stretch/grow, wrap, перенос текста по метрикам Inter) |
| `scene-run.js` | Прогон `../plugin/code.js` через мок, расчёт раскладки, экспорт `scene.json` |
| `fig-serialize.js` | Сцена → `canvas-new.fig`: Kiwi `NodeChange[]` (stackMode/stackPadding/…, TEXT с fontName+lines, GRADIENT_*, DROP_SHADOW), схема и версия — из текущего `task manager.fig` |
| `assemble.py` | Миниатюра-полоса всех экранов (PIL, посимвольное позиционирование по метрикам) + `meta.json` |
| `make-fig.js` | Сборка ZIP (`canvas.fig` + `thumbnail.png` + `meta.json` + пустая `images/`) поверх `../../task manager.fig` |
| `render.py` | Растеризация экранов для визуальной проверки |
| `font-metrics.py` | Извлечение advance-метрик Inter 400–700 из woff2 приложения |
| `inter-metrics.json` | Кэш метрик (генерируется `npm run metrics`) |

Формат `.fig` (по документации OpenFig и разбору исходного файла):

```
canvas.fig = "fig-kiwi"(8B) + u32 version(101) +
             u32 len + deflateRaw(kiwi-схема) +
             u32 len + zstd(kiwi Message{nodeChanges, blobs})
ZIP (store) = canvas.fig + thumbnail.png + meta.json + images/
```

`fillGeometry`/`derivedTextData` опускаются — Figma пересчитывает их при
открытии; `fontName.postscript` заполняется всегда (`Inter-SemiBold` и т.п.).
Изменения плагина автоматически попадают в бинарник — правьте
`figma/plugin/code.js` и запускайте `npm run build`.
