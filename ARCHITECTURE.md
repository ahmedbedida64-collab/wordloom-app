# ARCHITECTURE.md — Wordloom Technical Architecture

## 1. System Overview
Wordloom is a high-performance, immersive literary workspace that combines traditional clothbound book craftsmanship with real-time 3D React Three Fiber (R3F) scenes, spaced-repetition vocabulary review, and custom book generation tools.

---

## 2. Directory Structure
```
/
├── server.ts                 # Express server with Vite middleware
├── src/
│   ├── App.tsx               # Main application controller & view router
│   ├── index.css             # Holistic theme variables, Gemini glow & animations
│   ├── main.tsx              # React entry point
│   ├── components/
│   │   ├── BookAudioReader.tsx # Immersive reading & audio playback view
│   │   ├── CreateBg3D.tsx    # 3D backdrop for custom book creation
│   │   ├── ExportAdditionModal.tsx # Export & backup modal
│   │   ├── LibraryBg3D.tsx   # 3D library bookshelf scene
│   │   ├── ReviewBg3D.tsx    # 3D review flashcard scene
│   │   ├── SettingsBg3D.tsx  # 3D hardware settings panel scene
│   │   ├── library3d/        # Clothbound volume 3D components & materials
│   │   └── scenes3d/         # Shared 3D scene canvas & textures
│   ├── data/                 # Catalog books & review game configurations
│   └── utils/                # Cover frame generators, review algorithms & archive tools
└── package.json
```

---

## 3. Core Architectural Modules
1. **View Router (`src/App.tsx`)**: Manages active view states (`library-view`, `vocabulary-view`, `custom-book-view`, `settings-view`, `reading-view`, `game-view`) with smooth transition physics.
2. **3D Spatial Backgrounds (`src/components/scenes3d/` & `library3d/`)**: Renders hardware controls, clothbound cuboids, study card decks, and book spines using React Three Fiber.
3. **Holistic Mood Engine (`src/index.css`)**: Dynamically switches CSS variables for `white`, `black`, `brown`, `fern`, and `sky` themes across all UI surfaces and 3D lighting.
4. **Data Persistence Layer**: LocalStorage synchronization for book reading progress, favorites, and history.
