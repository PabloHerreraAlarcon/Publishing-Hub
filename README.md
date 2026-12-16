# Grilla Studio

Plataforma web editorial para **Growth & Content Managers** diseñada para presentar calendarios de programación de redes sociales a empresas contratadas, recibir aprobaciones en 1 clic y centralizar observaciones con una estética premium.

## Características principales

- **Enlaces privados por empresa (`/c/:shareToken`)**: cada empresa accede únicamente a su calendario, piezas y progreso sin contraseñas ni fricción.
- **Panel de Growth & Content Manager (`/`)**: gestiona múltiples empresas, personaliza color de marca, mensaje de bienvenida, enlace privado, y programa publicaciones con subida directa de imágenes.
- **3 vistas editoriales**:
  - **Calendario mensual** con miniaturas visuales por día y estado.
  - **Vista Feed** (grilla 4:5 para evaluar armonía visual).
  - **Lista Editorial** (evolución premium de la planilla Excel con aprobación rápida).
- **Estudio de Revisión Split-Screen**: alterna entre **Vista Previa Social realista** y **Pieza Limpia HD**, copia el copy en un clic, aprueba o solicita cambios y conversa en el hilo de observaciones con estado *Resuelta*.
- **Modo Editorial Claro + Toggle Modo Oscuro**.
- **Persistencia real**: API Express + SQLite nativo (`node:sqlite`, cero compilación nativa) + subida de piezas gráficas en `server/uploads/`.

## Cómo ejecutar en local

```bash
cd grilla-studio
npm install
npm run dev
```

- **Panel Growth Manager**: `http://localhost:5173`
- **Portal Privado Demo (Servimec)**: `http://localhost:5173/c/servimec-automotriz`
- **Portal Privado Demo (Aurea Clínica)**: `http://localhost:5173/c/aurea-clinica-estetica`

## Despliegue a producción

```bash
npm run build
npm start
```

Express sirve tanto la API (`/api/*`), las piezas subidas (`/uploads/*`) como el frontend compilado (`dist/`) desde el puerto `PORT` (por defecto `3001`), listo para desplegar en **Railway**, **Render**, **Fly.io** o cualquier VPS con Node.js 22+.
