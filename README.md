# Примерка шкафа (Android + iPhone AR)

Веб-приложение для примерки шкафа «Орех» (`180 × 240 × 60 см`, тестовая 3D-модель) через камеру смартфона в масштабе 1:1 и расчёта зазоров по размерам комнаты.

## Возможности

- **Камера в браузере (без установки):** работает прямо на странице на любом Android или iPhone через `getUserMedia` (задняя камера + 3D-шкаф с регулировкой масштаба и высоты, без ARCore и дополнительных установок).
- **Точный AR 1:1 (Android Scene Viewer):** нативная примерка через `public/models/wardrobe.glb` с запретом изменения размера (`resizable=false`).
- **Точный AR 1:1 (iPhone / iPad Safari AR Quick Look):** нативная примерка через `public/models/wardrobe.usdz` с `ar-modes="quick-look webxr scene-viewer"`, `ar-scale="fixed"` и `#allowsContentScaling=0`.
- **ПК и расчёт по замерам:** интерактивный 3D-просмотр модели, ввод габаритов комнаты/ниши в см, расчёт запасов и 3D-схема.

## Локальный запуск

```bash
npm run serve
```

Откройте `http://127.0.0.1:4173`.

> **Важно для телефона:** для работы AR-камеры на Android и iPhone сайт должен открываться по **HTTPS** (локальный `http://127.0.0.1` работает только на самом ПК).

## Быстрая публикация по HTTPS (Cloudflare Pages)

Всю папку `public/` можно опубликовать как статический сайт за 1 минуту:

```bash
npx wrangler pages deploy public --project-name shkaf-primerka
```

Либо загрузите содержимое папки `public/` напрямую в интерфейсе Cloudflare Pages / GitHub Pages / Netlify — получите готовую `https://...` ссылку для открытия с Android и iPhone.

## Замена тестовой 3D-модели на финальную

Замените два файла, сохраняя их реальные размеры в метрах (`1.80 × 2.40 × 0.60 м`) и точку опоры пола `Y = 0`:

1. `public/models/wardrobe.glb` (для Android и 3D-просмотра в браузере)
2. `public/models/wardrobe.usdz` (для iPhone / iPad Safari AR Quick Look)

Чтобы пересоздать тестовую модель программно:

```bash
npm run generate-models
```
