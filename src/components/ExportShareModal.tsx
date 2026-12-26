import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileDown,
  FileText,
  FileUp,
  Image as ImageIcon,
  Layers,
  Link2,
  Printer,
  Radio,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { PRESENCE_COLORS } from '../constants/palette';
import { exportBoardToPdfBlob } from '../engine/pdfExporter';
import { estimateExportDimensions, exportBoardToPngBlob } from '../engine/pngExporter';
import { exportBoardToSvgBlob } from '../engine/svgExporter';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  buildBoardShareUrl,
  downloadBlob,
  downloadBoardBackup,
  downloadWorkspaceBackup,
  readBackupFile,
} from '../storage/shareCodec';
import { boardStore } from '../store/boardStore';
import { useBoardStore } from '../store/useBoardStore';

interface ExportShareModalProps {
  open: boolean;
  onClose: () => void;
  onOpenLiveRoom?: () => void;
}

type ModalTab = 'share' | 'png' | 'svg' | 'pdf' | 'backup';

function slugifyName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'syncspace-board'
  );
}

export const ExportShareModal: React.FC<ExportShareModalProps> = ({
  open,
  onClose,
  onOpenLiveRoom,
}) => {
  const { activeBoard, boards, selectedIds, theme, userProfile, peers, toolStyles } = useBoardStore();
  const [tab, setTab] = useState<ModalTab>('png');

  // Shared export options
  const hasSelection = selectedIds.length > 0;
  const [scope, setScope] = useState<'board' | 'selection'>('board');
  const [backgroundMode, setBackgroundMode] = useState<'solid' | 'transparent'>('solid');
  const [includePattern, setIncludePattern] = useState(true);
  const [pngScale, setPngScale] = useState<1 | 2 | 3>(2);
  const [paperSize, setPaperSize] = useState<'letter' | 'a4'>('letter');
  const [includePdfTitle, setIncludePdfTitle] = useState(true);

  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useFocusTrap(dialogRef, open);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const effectiveScope: 'board' | 'selection' =
    scope === 'selection' && hasSelection ? 'selection' : 'board';

  const pngEstimate = useMemo(
    () =>
      estimateExportDimensions(
        activeBoard.elements,
        effectiveScope,
        selectedIds,
        pngScale,
        48,
      ),
    [activeBoard.elements, effectiveScope, selectedIds, pngScale],
  );

  if (!open) return null;

  const sameBoardPeers = peers.filter((p) => p.boardId === activeBoard.id);

  const handleCopyLink = async () => {
    setErrorMsg(null);
    setNotice(null);
    const { url, tooLarge } = buildBoardShareUrl(activeBoard);
    if (tooLarge) {
      setNotice(
        'This board has lots of details for a link. Try saving a backup file under the Backup tab instead.',
      );
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      boardStore.showToast('Board link copied');
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopied(false);
      }, 2000);
    } catch {
      setNotice('Copy was blocked by your browser. You can save a backup file instead.');
    }
  };

  const handleExportPng = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const blob = await exportBoardToPngBlob(activeBoard.elements, theme, {
        scale: pngScale,
        backgroundMode,
        includePattern: backgroundMode === 'solid' && includePattern,
        background: activeBoard.background,
        scope: effectiveScope,
        selectedIds,
      });
      if (!blob) {
        setErrorMsg('Could not create the image right now. Please try a smaller size.');
        return;
      }
      downloadBlob(blob, `${slugifyName(activeBoard.name)}-${pngScale}x.png`);
      boardStore.showToast(`Saved ${pngScale}× PNG image`);
    } finally {
      setBusy(false);
    }
  };

  const handleExportSvg = () => {
    setErrorMsg(null);
    try {
      const blob = exportBoardToSvgBlob(activeBoard.elements, theme, {
        backgroundMode,
        includePattern: backgroundMode === 'solid' && includePattern,
        background: activeBoard.background,
        scope: effectiveScope,
        selectedIds,
        title: activeBoard.name,
      });
      downloadBlob(blob, `${slugifyName(activeBoard.name)}.svg`);
      boardStore.showToast('Saved SVG graphic');
    } catch {
      setErrorMsg('Could not create the SVG file right now. Please try again.');
    }
  };

  const handleExportPdf = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const blob = await exportBoardToPdfBlob(activeBoard.elements, theme, {
        paper: paperSize,
        title: activeBoard.name,
        includeHeader: includePdfTitle,
        background: activeBoard.background,
        includePattern,
        scope: effectiveScope,
        selectedIds,
      });
      if (!blob) {
        setErrorMsg('Could not create the PDF right now. Please try again.');
        return;
      }
      downloadBlob(blob, `${slugifyName(activeBoard.name)}.pdf`);
      boardStore.showToast('Saved printable PDF');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBoardBackup = () => {
    downloadBoardBackup(activeBoard);
    boardStore.showToast('Saved board backup');
  };

  const handleSaveWorkspaceBackup = () => {
    const allBoards = boardStore.getAllBoardsForBackup();
    downloadWorkspaceBackup(allBoards, activeBoard.id, {
      theme,
      toolStyles,
      userProfile,
    });
    boardStore.showToast(
      allBoards.length === 1 ? 'Saved backup of 1 board' : `Saved backup of ${allBoards.length} boards`,
    );
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const parsed = await readBackupFile(file);
      if (parsed.kind === 'workspace') {
        boardStore.importWorkspaceBackup({
          boards: parsed.boards,
          activeBoardId: parsed.activeBoardId,
          preferences: parsed.preferences,
        });
      } else {
        boardStore.importBoard(parsed.board);
      }
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not open that backup file. Please try again.',
      );
    }
  };

  const tabs: { id: ModalTab; label: string; icon: React.ReactNode }[] = [
    { id: 'share', label: 'Share', icon: <Share2 className="h-3.5 w-3.5" /> },
    { id: 'png', label: 'PNG', icon: <ImageIcon className="h-3.5 w-3.5" /> },
    { id: 'svg', label: 'SVG', icon: <Layers className="h-3.5 w-3.5" /> },
    { id: 'pdf', label: 'PDF', icon: <Printer className="h-3.5 w-3.5" /> },
    { id: 'backup', label: 'Backup', icon: <FileText className="h-3.5 w-3.5" /> },
  ];

  const ScopeSelector = (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
        What to include
      </p>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
        <button
          type="button"
          onClick={() => setScope('board')}
          className={`rounded-lg py-1.5 text-xs font-semibold transition ${
            effectiveScope === 'board'
              ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          Entire board
        </button>
        <button
          type="button"
          disabled={!hasSelection}
          onClick={() => setScope('selection')}
          className={`rounded-lg py-1.5 text-xs font-semibold transition disabled:opacity-40 ${
            effectiveScope === 'selection'
              ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          Selected ({selectedIds.length})
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="animate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Export and share board"
        className="animate-popover w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700/80 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Export & Share
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {activeBoard.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="border-b border-slate-100 px-5 py-2.5 dark:border-slate-800">
          <div
            role="tablist"
            aria-label="Export formats"
            className="grid grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => {
                  setTab(t.id);
                  setErrorMsg(null);
                  setNotice(null);
                }}
                className={`flex h-8 items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-all duration-150 ${
                  tab === t.id
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {t.icon}
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Tab Body */}
        <div className="space-y-4 p-5">
          {tab === 'share' && (
            <>
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Users className="h-3.5 w-3.5 text-indigo-500" />
                  <span>Your display name</span>
                  {sameBoardPeers.length > 0 && (
                    <span className="ml-auto rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                      {sameBoardPeers.length + 1} windows open
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={userProfile.name}
                    onChange={(e) => boardStore.updateUserProfile({ name: e.target.value })}
                    maxLength={24}
                    placeholder="Your name"
                    onKeyDown={(e) => e.stopPropagation()}
                    className="h-9 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <div className="flex items-center gap-1">
                    {PRESENCE_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => boardStore.updateUserProfile({ color: c })}
                        style={{ backgroundColor: c }}
                        aria-label="Choose badge color"
                        className={`h-5 w-5 rounded-full transition hover:scale-110 ${
                          userProfile.color === c
                            ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900'
                            : ''
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Every edit saves automatically on this device and stays synced across open
                  windows right away.
                </p>
              </div>

              <button
                type="button"
                onClick={handleCopyLink}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 active:scale-[0.99]"
              >
                {copied ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
                <span>{copied ? 'Link copied!' : 'Copy board link'}</span>
              </button>

              {onOpenLiveRoom && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLiveRoom();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200"
                >
                  <Radio className="h-4 w-4" />
                  <span>Share Live Room</span>
                </button>
              )}

              {notice && (
                <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                  {notice}
                </p>
              )}
            </>
          )}

          {tab === 'png' && (
            <>
              {ScopeSelector}

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Image sharpness
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    [1, '1×', 'Standard'],
                    [2, '2×', 'Sharp'],
                    [3, '3×', 'Print ready'],
                  ] as const).map(([s, badge, desc]) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setPngScale(s)}
                      className={`rounded-xl border py-2 text-center transition ${
                        pngScale === s
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="block text-xs font-bold">{badge}</span>
                      <span className="text-[10px] opacity-75">{desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Background
                </p>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setBackgroundMode('solid')}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      backgroundMode === 'solid'
                        ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    Solid color
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackgroundMode('transparent')}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      backgroundMode === 'transparent'
                        ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    Transparent
                  </button>
                </div>
                {backgroundMode === 'solid' && activeBoard.background !== 'blank' && (
                  <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={includePattern}
                      onChange={(e) => setIncludePattern(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Include {activeBoard.background} pattern
                  </label>
                )}
              </div>

              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <span>Output size</span>
                <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {pngEstimate.pixelWidth} × {pngEstimate.pixelHeight} px
                  {pngEstimate.clamped ? ' (auto-fitted)' : ''}
                </span>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleExportPng}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                <span>{busy ? 'Creating image...' : 'Download PNG image'}</span>
              </button>
            </>
          )}

          {tab === 'svg' && (
            <>
              {ScopeSelector}

              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Background
                </p>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setBackgroundMode('solid')}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      backgroundMode === 'solid'
                        ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    Solid color
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackgroundMode('transparent')}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      backgroundMode === 'transparent'
                        ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    Transparent
                  </button>
                </div>
                {backgroundMode === 'solid' && activeBoard.background !== 'blank' && (
                  <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={includePattern}
                      onChange={(e) => setIncludePattern(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Include {activeBoard.background} pattern
                  </label>
                )}
              </div>

              <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                Stays razor-sharp at any zoom size — ideal for slides, documents, and design tools.
                Keeps text, curved arrows, sticky notes, and shadows intact.
              </p>

              <button
                type="button"
                onClick={handleExportSvg}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
              >
                <Download className="h-4 w-4" />
                <span>Download SVG file</span>
              </button>
            </>
          )}

          {tab === 'pdf' && (
            <>
              {ScopeSelector}

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Page size
                </p>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setPaperSize('letter')}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      paperSize === 'letter'
                        ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    US Letter
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaperSize('a4')}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      paperSize === 'a4'
                        ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-indigo-300'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    A4
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={includePdfTitle}
                    onChange={(e) => setIncludePdfTitle(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Show board title at top of page
                </label>
                {activeBoard.background !== 'blank' && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={includePattern}
                      onChange={(e) => setIncludePattern(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Include subtle {activeBoard.background} pattern
                  </label>
                )}
              </div>

              <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                Automatically picks wide or tall orientation so your whole board fits cleanly on one printable page.
              </p>

              <button
                type="button"
                disabled={busy}
                onClick={handleExportPdf}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
              >
                <Printer className="h-4 w-4" />
                <span>{busy ? 'Creating PDF...' : 'Download printable PDF'}</span>
              </button>
            </>
          )}

          {tab === 'backup' && (
            <>
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleSaveBoardBackup}
                  className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700/80"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-800 dark:text-white">
                      Save this board
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Download "{activeBoard.name}" to keep or share
                    </p>
                  </div>
                  <FileDown className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                </button>

                <button
                  type="button"
                  onClick={handleSaveWorkspaceBackup}
                  className="flex w-full items-center justify-between rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-left transition hover:bg-indigo-100/70 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/20"
                >
                  <div>
                    <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                      Save full workspace backup
                    </p>
                    <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                      Includes all {boards.length} {boards.length === 1 ? 'board' : 'boards'} and your preferences
                    </p>
                  </div>
                  <FileDown className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 px-4 py-3 text-xs font-semibold text-slate-700 transition hover:border-indigo-400 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FileUp className="h-4 w-4" />
                  <span>Restore from backup file</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".syncspace,.syncspace-workspace"
                  onChange={handleRestoreFile}
                  className="hidden"
                />
                <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                  Restoring safely adds your backed-up boards without erasing existing ones.
                </p>
              </div>
            </>
          )}

          {errorMsg && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {activeBoard.elements.length} {activeBoard.elements.length === 1 ? 'item' : 'items'} on this board
          </span>
          {!confirmClear ? (
            <button
              type="button"
              disabled={activeBoard.elements.length === 0}
              onClick={() => setConfirmClear(true)}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear board
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  boardStore.clearActiveBoard();
                  setConfirmClear(false);
                  onClose();
                }}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Clear everything
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
