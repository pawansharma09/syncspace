import { useEffect, useRef, useState } from 'react';
import { readRoomCodeFromUrl } from './collab/roomProtocol';
import { CanvasViewport } from './components/CanvasViewport';
import { CollabBanners } from './components/CollabBanners';
import { DashboardView } from './components/DashboardView';
import { ExportShareModal } from './components/ExportShareModal';
import { InspectorPanel } from './components/InspectorPanel';
import { LayersPagesDrawer } from './components/LayersPagesDrawer';
import { LiveRoomModal } from './components/LiveRoomModal';
import { Minimap } from './components/Minimap';
import { PresentationMode } from './components/PresentationMode';
import { ReactionBurst } from './components/ReactionBurst';
import { ShortcutsModal } from './components/ShortcutsModal';
import { StyleToolbar } from './components/StyleToolbar';
import { TemplateGalleryModal } from './components/TemplateGalleryModal';
import { Toast } from './components/Toast';
import { ToolDock } from './components/ToolDock';
import { TopLeftBar } from './components/TopLeftBar';
import { TopRightBar } from './components/TopRightBar';
import { ViewControls } from './components/ViewControls';
import { WelcomeScreen } from './components/WelcomeScreen';
import type { CanvasInteractionController } from './engine/interactionController';
import { hasSeenWelcome, markWelcomeSeen } from './storage/boardStorage';
import { boardStore } from './store/boardStore';
import { useBoardStore } from './store/useBoardStore';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export default function App() {
  const controllerRef = useRef<CanvasInteractionController | null>(null);
  const { inspectorOpen, layersOpen } = useBoardStore();
  const [exportOpen, setExportOpen] = useState(false);
  const [liveRoomOpen, setLiveRoomOpen] = useState(false);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [presentOpen, setPresentOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(
    () => !hasSeenWelcome() && !readRoomCodeFromUrl(),
  );

  const toggleLayersPanel = () => {
    const next = !layersOpen;
    if (next && typeof window !== 'undefined' && window.innerWidth < 768) {
      boardStore.setInspectorOpen(false);
    }
    boardStore.setLayersOpen(next);
  };

  const toggleInspectorPanel = () => {
    const next = !inspectorOpen;
    if (next && typeof window !== 'undefined' && window.innerWidth < 768) {
      boardStore.setLayersOpen(false);
    }
    boardStore.setInspectorOpen(next);
  };

  const dismissWelcome = () => {
    markWelcomeSeen();
    setWelcomeOpen(false);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.code === 'Space') {
        e.preventDefault();
        controllerRef.current?.setSpacePanning(true);
        return;
      }

      if (key === 'escape') {
        if (welcomeOpen) {
          dismissWelcome();
          return;
        }
        if (presentOpen) {
          setPresentOpen(false);
          return;
        }
        if (exportOpen || liveRoomOpen || templatesOpen || shortcutsOpen) {
          setExportOpen(false);
          setLiveRoomOpen(false);
          setTemplatesOpen(false);
          setShortcutsOpen(false);
          return;
        }
        if (dashboardOpen) {
          setDashboardOpen(false);
          return;
        }
        boardStore.clearSelection();
        boardStore.setTool('select');
        return;
      }

      if (
        welcomeOpen ||
        presentOpen ||
        dashboardOpen ||
        exportOpen ||
        liveRoomOpen ||
        templatesOpen ||
        shortcutsOpen
      ) {
        return;
      }

      if (mod) {
        if (key === 'z') {
          e.preventDefault();
          if (e.shiftKey) boardStore.redo();
          else boardStore.undo();
          return;
        }
        if (key === 'y') {
          e.preventDefault();
          boardStore.redo();
          return;
        }
        if (key === 'c') {
          e.preventDefault();
          boardStore.copySelected();
          return;
        }
        if (key === 'v') {
          e.preventDefault();
          boardStore.pasteClipboard();
          return;
        }
        if (key === 'd') {
          e.preventDefault();
          boardStore.duplicateSelected();
          return;
        }
        if (key === 'a') {
          e.preventDefault();
          boardStore.selectAll();
          return;
        }
        if (key === 'g') {
          e.preventDefault();
          if (e.shiftKey) boardStore.ungroupSelected();
          else boardStore.groupSelected();
          return;
        }
        if (e.shiftKey && key === 'l') {
          e.preventDefault();
          boardStore.toggleLockSelected();
          return;
        }
        if (key === '0') {
          e.preventDefault();
          controllerRef.current?.resetZoom();
          return;
        }
        if (key === '=' || key === '+') {
          e.preventDefault();
          controllerRef.current?.zoomByFactor(1.2);
          return;
        }
        if (key === '-') {
          e.preventDefault();
          controllerRef.current?.zoomByFactor(0.83);
          return;
        }
        if (key === ']') {
          e.preventDefault();
          boardStore.reorderSelected(e.shiftKey ? 'front' : 'forward');
          return;
        }
        if (key === '[') {
          e.preventDefault();
          boardStore.reorderSelected(e.shiftKey ? 'back' : 'backward');
          return;
        }
        return;
      }

      if (e.shiftKey && key === '1') {
        e.preventDefault();
        controllerRef.current?.fitAllToView(true);
        return;
      }

      if (e.shiftKey && key === 'r') {
        boardStore.setTool('roundedRect');
        return;
      }

      if (e.key === '?' || (e.shiftKey && key === '/')) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      switch (key) {
        case 'v':
          boardStore.setTool('select');
          break;
        case 'h':
          boardStore.setTool('hand');
          break;
        case 'p':
          boardStore.setTool('pen');
          break;
        case 'm':
          boardStore.setTool('highlighter');
          break;
        case 'r':
          boardStore.setTool('rectangle');
          break;
        case 'd':
          boardStore.setTool('diamond');
          break;
        case 'o':
          boardStore.setTool('ellipse');
          break;
        case 'a':
          boardStore.setTool('arrow');
          break;
        case 'l':
          boardStore.setTool('line');
          break;
        case 't':
          boardStore.setTool('text');
          break;
        case 'n':
          boardStore.setTool('sticky');
          break;
        case 'e':
          boardStore.setTool('eraser');
          break;
        case 'g':
          boardStore.cycleBackground();
          break;
        case 'delete':
        case 'backspace':
          boardStore.deleteSelected();
          break;
        case 'arrowleft':
          e.preventDefault();
          boardStore.nudgeSelected(e.shiftKey ? -10 : -2, 0);
          break;
        case 'arrowright':
          e.preventDefault();
          boardStore.nudgeSelected(e.shiftKey ? 10 : 2, 0);
          break;
        case 'arrowup':
          e.preventDefault();
          boardStore.nudgeSelected(0, e.shiftKey ? -10 : -2);
          break;
        case 'arrowdown':
          e.preventDefault();
          boardStore.nudgeSelected(0, e.shiftKey ? 10 : 2);
          break;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        controllerRef.current?.setSpacePanning(false);
      }
    };

    const handleBlur = () => {
      controllerRef.current?.setSpacePanning(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [
    exportOpen,
    liveRoomOpen,
    templatesOpen,
    shortcutsOpen,
    dashboardOpen,
    presentOpen,
    welcomeOpen,
  ]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#F7F8FA] text-slate-900 dark:bg-[#12151C] dark:text-slate-100">
      <CanvasViewport controllerRef={controllerRef} />

      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col gap-2 p-3">
        <div className="flex items-start justify-between gap-2">
          <TopLeftBar
            layersOpen={layersOpen}
            onToggleLayers={toggleLayersPanel}
            onOpenDashboard={() => {
              boardStore.flushPendingTextEdit();
              boardStore.flushPendingSave();
              setDashboardOpen(true);
            }}
            onOpenTemplates={() => setTemplatesOpen(true)}
          />
          <div className="hidden justify-center lg:flex">
            <StyleToolbar />
          </div>
          <TopRightBar
            inspectorOpen={inspectorOpen}
            onToggleInspector={toggleInspectorPanel}
            onOpenShare={() => setExportOpen(true)}
            onOpenLiveRoom={() => setLiveRoomOpen(true)}
            onOpenPresent={() => {
              boardStore.flushPendingTextEdit();
              setPresentOpen(true);
            }}
          />
        </div>
        <div className="flex justify-center lg:hidden">
          <StyleToolbar />
        </div>
      </header>

      <CollabBanners />

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end md:inset-x-auto md:bottom-16 md:left-3 md:top-[68px] md:z-20 md:items-start">
        <LayersPagesDrawer
          open={layersOpen}
          onClose={() => boardStore.setLayersOpen(false)}
        />
      </div>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end md:inset-x-auto md:bottom-16 md:right-3 md:top-[68px] md:z-20 md:items-start">
        <InspectorPanel
          open={inspectorOpen}
          onClose={() => boardStore.setInspectorOpen(false)}
        />
      </div>

      <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 p-3 pb-[calc(12px+env(safe-area-inset-bottom))] md:flex-row md:items-end md:justify-between">
        <div className="order-2 flex w-full items-center justify-between md:order-1 md:w-auto">
          <Minimap controllerRef={controllerRef} />
          <div className="md:hidden">
            <ViewControls
              controllerRef={controllerRef}
              onOpenShortcuts={() => setShortcutsOpen(true)}
            />
          </div>
        </div>

        <div className="order-1 flex justify-center md:order-2 md:flex-1">
          <ToolDock />
        </div>

        <div className="order-3 hidden md:block">
          <ViewControls
            controllerRef={controllerRef}
            onOpenShortcuts={() => setShortcutsOpen(true)}
          />
        </div>
      </footer>

      <ReactionBurst />
      <Toast />
      <DashboardView
        open={dashboardOpen}
        onClose={() => setDashboardOpen(false)}
        onOpenTemplates={() => setTemplatesOpen(true)}
      />
      <TemplateGalleryModal
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        onCreated={() => setDashboardOpen(false)}
      />
      <LiveRoomModal open={liveRoomOpen} onClose={() => setLiveRoomOpen(false)} />
      <ExportShareModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onOpenLiveRoom={() => setLiveRoomOpen(true)}
      />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <PresentationMode open={presentOpen} onClose={() => setPresentOpen(false)} />
      <WelcomeScreen
        open={welcomeOpen}
        onEnterBoard={dismissWelcome}
        onBrowseBoards={() => {
          dismissWelcome();
          setDashboardOpen(true);
        }}
        onStartBlank={() => {
          dismissWelcome();
          boardStore.createNewBoard('Untitled Board');
        }}
      />
    </div>
  );
}
