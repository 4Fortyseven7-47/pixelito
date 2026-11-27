# Pixelito

Consola de bolsillo para el celular (app web instalable) que corre juegos de GB, GBC y GBA con una carcasa vertical original.

- Motor: mGBA a través de EmulatorJS (licencia GPL-3.0, ver `data/LICENSE-EmulatorJS.txt`).
- Los juegos se agregan desde el celular con "+ AGREGAR JUEGO" y se guardan solo en ese dispositivo (IndexedDB).
- "⬇ Descargar juegos gratis": catálogo de 56 juegos homebrew con licencia abierta (fuente: Homebrew Hub / github.com/gbdev/database). Se descargan directo a Mis juegos.
- Menú: guardar/cargar partida, velocidad x2, sonido, color de carcasa, pantalla completa.
- Funciona sin conexión después de la primera visita (service worker).

Para probar en un computador: `python3 -m http.server` en esta carpeta y abrir http://localhost:8000.
Teclado: flechas, X = A, Z = B, Enter = Start, Shift = Select, A/S = L/R, Esc = menú.

No incluye juegos. Usa solo copias de tus propios cartuchos o juegos homebrew de libre distribución.
