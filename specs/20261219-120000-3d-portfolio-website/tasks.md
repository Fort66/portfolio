# Implementation Tasks: 3D Portfolio Website

## Phase 1: Project Setup & Foundation
- [ ] **Task 1.1: Initialize Project**
    - Create Vite + React project.
    - Install core dependencies: `three`, `@types/three`, `@react-three/fiber`, `@react-three/drei`, `gsap`, `framer-motion`, `lucide-react`, `zustand`, `tailwindcss`, `postcss`, `autoprefixer`.
    - Configure Tailwind CSS and folder structure (`/src/components`, `/src/hooks`, `/src/scenes`, `/src/assets`, `/src/store`).
- [ ] **Task 1.2: Base Scene Setup**
    - Implement the main `App` component with a full-screen `<Canvas>`.
    - Set up global lighting (AmbientLight, DirectionalLight, and an Environment map).
    - Implement a basic `LoadingScreen` component using `useProgress` from `@react-three/drei`.

## Phase 2: Hero Section
- [ ] **Task 2.1: Python Logo Implementation**
    - Import the 3D Python logo (GLB).
    - Create the `HeroSection` component.
    - Implement a continuous rotation animation for the logo.
    - Apply metallic blue-yellow material properties.
- [ ] **Task 2.2: Hero UI Overlay**
    - Create the 2D text overlay for the developer's name and role using Tailwind CSS.
    - Implement entrance animations for the text using `framer-motion`.

## Phase 3: Tech Stack Carousel
- [ ] **Task 3.1: 3D Ring Logic**
    - Create a `TechStackCarousel` component.
    - Implement the mathematical positioning of technology icons in a ring.
    - Implement scroll-based or mouse-based rotation of the ring.
- [ ] **Task 3.2: Interaction & Zoom**
    - Add hover effects (scaling/lifting) to icons.
    - Implement the `CameraController` logic for zooming into a selected icon.
    - Create the "Glass-style" modal component for technology details.
    - Implement the "Close Modal" animation to return the camera to the carousel.

## Phase 4: Projects Carousel
- [ ] **Task 4.1: 3D Project Cards**
    - Create a `ProjectsCarousel` component.
    - Implement the 3D ring logic for project cards (using planes or 3D models).
    - Implement scroll-based rotation.
- [ ] **Task 4.2: Project Detail View**
    - Implement the camera zoom-in effect for selected projects.
    - Create the detailed project card UI (Title, Description, GitHub Link).
    - Implement the "Close Detail" camera return animation.

## Phase 5: Footer & Contact
- [ ] **Task 5.1: 3D Social Icons**
    - Create a `FooterSection` component.
    - Implement 3D icons for Telegram, VK, GitHub, and Email.
    - Add hover and click interactions for each icon.
- [ ] **Task 5.2: Contact Integration**
    - Implement the click actions (e.g., opening email client, copying email to clipboard).

## Phase 6: Polish & Optimization
- [ ] **Task 6.1: Smooth Transitions**
    - Implement smooth scroll-based section transitions (using `gsap` or `framer-motion`).
    - Ensure seamless camera movement between the Hero, Stack, and Projects sections.
- [ ] **Task 6.2: Performance & Optimization**
    - Optimize 3D models (Draco compression).
    - Implement post-processing effects (e.g., Bloom for the metallic logo).
    - Conduct performance profiling to ensure 60 FPS.
    - Ensure responsiveness for different screen sizes and aspect ratios.
