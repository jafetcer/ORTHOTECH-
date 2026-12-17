# Pipeline de imágenes de producto

Las fotos que se muestran en catálogo, pedido, inventario y PDF se extraen de las listas de precios (PDF)
del proveedor, por lo que coinciden con lo que el proveedor reconoce. Cada producto del catálogo guarda
`products.imageKey`; los archivos están en `client/public/img/webp/<key>.webp` (pantalla) y
`client/public/img/jpg/<key>.jpg` (PDF).

1. `python3 images_map.py` (v4) — para cada PDF y página localiza los códigos impresos (pdfplumber) y las celdas de
   tabla (líneas de la tabla); asigna a cada código la imagen de SU celda o de la columna contigua (nunca la de otro
   renglón). Las líneas horizontales dobles se colapsan. Respaldo para listas con instrumentos sueltos (fijación
   externa, "Individual Instrument Set"): una foto de referencia en la columna "Pictures" se asigna a todos los códigos
   cuya fila cae dentro de su alto (la misma foto puede abarcar 2–3 renglones del mismo tipo). Genera `/home/ubuntu/catalog/images_raw/` e `images_map.json` (con w/h/página de cada figura).
2. `python3 images_clean.py` — quita líneas de tabla, recorta al contenido y reduce tamaño. Genera
   `/home/ubuntu/catalog/images_final/` y `images_final_map.json`.
3. `python3 images_export.py` — exporta WebP (pantalla) y JPEG (PDF) deduplicados por hash y escribe
   `/home/ubuntu/catalog/images_key.json` ({código: clave}).
   `image_overrides.json` guarda fotos curadas (página + bbox) para códigos que la regla no puede resolver
   (el PDF imprime una sola foto para un grupo de renglones o para el kit y sus variantes AL/CR). Se revisan a ojo.
4. Copiar `images_web/webp/*` a `client/public/img/webp/` y `images_web/jpg/*` a `client/public/img/jpg/`.
5. `pnpm tsx server/seed-catalog.ts --force` aplica `imageKey` a cada producto (y a los productos con el mismo
   nombre). Al añadir una lista de precios nueva: extraer su texto/JSON, añadirla a `json/`, volver a correr 1–5.

Regla de herencia (`seed-catalog.ts`): un producto sin imagen propia sólo toma la de otro producto con el MISMO
nombre y el MISMO sistema (misma familia exacta, p. ej. todas las medidas de "Tornillo cortical 3.5 mm").
`overrides.json` (`trayKeys`) marca figuras de bandeja/juego de instrumental: si un implante (tornillo, perno, clavo,
placa, barra) sólo tenía la foto de la bandeja completa, se deja "Sin foto" (mostrar una bandeja junto a un perno
confunde al personal). Sets y cajas sí conservan su foto.

El catálogo sólo carga las líneas activas (lista blanca `ALLOWED_SOURCES` en `seed-catalog.ts`): placas de bloqueo y su
instrumental, clavos intramedulares y su instrumental, columna y fijación externa. Quedan fuera CMF, artroscopia,
motores y placas no bloqueadas. Total: 4,422 productos (4,358 implantes/piezas sueltas + 64 instrumentales).

Resultado actual (dic 2026): 607 imágenes únicas, 4,052 de 4,422 productos con foto (91.6 %),
40 implantes con foto de bandeja forzados a "Sin foto", 0 referencias con clave rota. El resto muestra la caja
"Sin foto" en la app y el texto "Sin foto" en el PDF.

## Instrumentales consolidados (un renglón = un instrumental)

Las 6 listas de instrumentales (Locking Plate Instrument Set 2024/2025, Intramedullary Nail Instrument Set
2024/2026, Spinal System Instrument Set) se cargan como UN solo producto por set: código, nombre, sistema, foto y UN
precio (unit = set). La descripción (`products.description`, una línea "qty × pieza (CÓDIGO)" por referencia) se
muestra colapsable en catálogo, carrito, pedido y diálogo de pedido, y en el PDF del pedido bajo
"DETALLE DE INSTRUMENTALES". `order_items.description` guarda una copia al agregar al pedido. Las piezas sueltas de
esas listas (y sus precios repetidos del set) no se cargan; los recambios de escariador a $35 tampoco (no son sets).

Pipeline: `python3 sets_extract.py` (un set = renglón de producto con precio; agrupa las piezas hasta el siguiente
renglón de producto; 3 layouts de tabla) → `/home/ubuntu/catalog/instrument_sets.json`; `set_name_es.py` traduce las
piezas que el JSON del proveedor no trae en español (columna espinal); el seed traduce por código desde el JSON y por
diccionario y consolida. Fotos de sets: `IMG_MAP_MERGE=1 python3 images_map.py ...` + `sets_images.py` para los
códigos sin foto (código vacío, repetido o título en chino). Resultado: 64 sets (10 LP-2024 + 1 + 15 LP-2025 + 11
IM-2024 + 15 IM-2026 + 12 espinal; INTERTAN sin código en el PDF, S-04 repetido y desambiguado como S-04-2, RQRG01
nuevo en 2025), 3,754 piezas y 2,286 referencias de piezas en total; todos con foto.

## Kits de fijación externa (lista "External System-2026")
Esa lista mezcla dos tipos de tabla (confirmado por el usuario con capturas):
- KITS: "Synthes External Fixator Instrument Set I/II/III" (WGZH1B01, WGZH2B01, WGZH3B01) y marcos (ZKK001…ZKK004, ZAS001…003,
  ZJY001/002/003/005, ZWX001, ZHH001): UN precio por set con un desglose de piezas (cantidad y precio unitario informativo).
- "Individual Instrument" (pág. 20-21) y accesorios sueltos (pág. 23: ZWXR0101/02, ZWXP0101/02, ZHHL01L/M/S, ZHHR01, ZHHP01,
  ZHH-G01): precio por pieza, se venden por separado.

Pipeline: `python3 sets_extract_external.py` → `/home/ubuntu/catalog/external_kits.json` (16 kits con piezas + `kitOnlyPieces`).
El seed (`seed-catalog.ts`) convierte cada kit en 1 renglón (categoría instrument, unidad set, precio del set, descripción
"qty × pieza (CÓDIGO)") y omite los renglones de `kitOnlyPieces` (piezas que sólo existen dentro de kits). Las piezas que
también están en la tabla Individual siguen como producto suelto. Fotos de kits: `image_overrides.json` (ZKK001/002/003, ZJY003).
