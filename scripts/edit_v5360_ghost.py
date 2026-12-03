#!/usr/bin/env python3
# ════════════════════════════════════════════════════════════════════
# edit_v5360_ghost.py — v5.36.0: the Kivora Ghost Sheet.
# The drawer becomes INVISIBLE: no handle, no card surface, no top
# border, no rounded container anywhere. Content emerges directly over
# the dimmed, subtly blurred backdrop; per-item neutral surfaces carry
# the structure. Menu tiles go monochrome. Settings keeps its real
# drag (moved to the header) and gains a framer entrance/exit pair.
# Count-checked.
# ════════════════════════════════════════════════════════════════════
import sys

def rep(path, old, new, want=1):
    s = open(path).read()
    n = s.count(old)
    if n != want:
        print(f'FAIL {path}: {n} (want {want}) :: {old[:76]}')
        sys.exit(1)
    open(path, 'w').write(s.replace(old, new))

C = 'app/chat/ChatClient.jsx'
G = 'components/GlobalCodeRunner.jsx'
B = 'components/BrowserApp.jsx'
W = 'components/workspace/WorkspaceShell.jsx'

# ── A. AI Settings sheet: Ghost + animated entrance/exit ──
rep(C, """      {settingsOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-[2px]"
          onClick={() => { setSettingsOpen(false); settingsReset() }}
        >
          <motion.div
            drag="y"
            dragListener={false}
            dragControls={settingsDragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.55 }}
            onDragEnd={(e, info) => { if (info.offset.y > 110 || info.velocity.y > 700) { setSettingsOpen(false); settingsReset() } }}
            className="absolute bottom-0 left-0 right-0 h-[92vh] bg-[#0a0a0a] border-t border-white/10 rounded-t-[28px] flex flex-col overflow-hidden animate-slide-up"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            onClick={e => e.stopPropagation()}
          >
            {/* Handle bar — swipe down to close (v5.30.44). No close X on
                the root header anymore: swipe, tap the dimmed backdrop, or
                press Escape — no way to get trapped. */}
            <div
              className="flex justify-center pt-2.5 pb-1 shrink-0 cursor-grab active:cursor-grabbing"
              style={{ touchAction: 'none' }}
              onPointerDown={e => settingsDragControls.start(e)}
            >
              <div className="w-10 h-1 rounded-full bg-[#444]" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-center px-4 py-2 relative min-h-[44px] shrink-0">""",
       """      <AnimatePresence>
      {settingsOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-[2px]"
          onClick={() => { setSettingsOpen(false); settingsReset() }}
        >
          <motion.div
            drag="y"
            dragListener={false}
            dragControls={settingsDragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.55 }}
            onDragEnd={(e, info) => { if (info.offset.y > 110 || info.velocity.y > 700) { setSettingsOpen(false); settingsReset() } }}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '110%' }}
            transition={{ duration: 0.3, ease: [0, 0, 0.2, 1] }}
            className="absolute bottom-0 left-0 right-0 h-[92vh] flex flex-col overflow-hidden"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            onClick={e => e.stopPropagation()}
          >
            {/* Header — Ghost Sheet (v5.36.0): no handle, no card surface;
                the header row drives the swipe-to-dismiss drag. No close X
                on the root header: swipe, tap the dimmed backdrop, or
                press Escape — no way to get trapped. */}
            <div
              className="flex items-center justify-center px-4 py-3 relative min-h-[44px] shrink-0 cursor-grab active:cursor-grabbing"
              style={{ touchAction: 'none' }}
              onPointerDown={e => settingsDragControls.start(e)}
            >""")
# overlay div → motion.div close + AnimatePresence close
rep(C, """          </motion.div>
        </div>
      )}

      {/* Main chat area — h-full + min-h-0 to prevent scroll collapse (research page pattern, commit 40cd66c) */}""",
       """          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Main chat area — h-full + min-h-0 to prevent scroll collapse (research page pattern, commit 40cd66c) */}""")

# ── B. Focus / Model / Pro menus: backdrops + Ghost cards ──
rep(C, """{focusSheetMounted && (
        <div
          className="chat-sheet-wrap"
          style={{ transform: focusDropdownOpen ? 'translateY(0)' : 'translateY(110%)', pointerEvents: focusDropdownOpen ? 'auto' : 'none' }}""",
       """{focusSheetMounted && (
        <div
          className="chat-sheet-backdrop"
          style={{ opacity: focusDropdownOpen ? 1 : 0, pointerEvents: focusDropdownOpen ? 'auto' : 'none' }}
          aria-hidden="true"
          onClick={() => setFocusDropdownOpen(false)}
        />
        )}
{focusSheetMounted && (
        <div
          className="chat-sheet-wrap"
          style={{ transform: focusDropdownOpen ? 'translateY(0)' : 'translateY(110%)', pointerEvents: focusDropdownOpen ? 'auto' : 'none' }}""")

rep(C, """{modelSheetMounted && (
        <div
          className="chat-sheet-wrap"
          style={{ transform: modelChipDropdownOpen ? 'translateY(0)' : 'translateY(110%)', pointerEvents: modelChipDropdownOpen ? 'auto' : 'none' }}""",
       """{modelSheetMounted && (
        <div
          className="chat-sheet-backdrop"
          style={{ opacity: modelChipDropdownOpen ? 1 : 0, pointerEvents: modelChipDropdownOpen ? 'auto' : 'none' }}
          aria-hidden="true"
          onClick={() => setModelChipDropdownOpen(false)}
        />
        )}
{modelSheetMounted && (
        <div
          className="chat-sheet-wrap"
          style={{ transform: modelChipDropdownOpen ? 'translateY(0)' : 'translateY(110%)', pointerEvents: modelChipDropdownOpen ? 'auto' : 'none' }}""")

rep(C, """{proSheetMounted && (
        <div
          className="chat-sheet-wrap"
          style={{ transform: proTypeDropdownOpen ? 'translateY(0)' : 'translateY(110%)', pointerEvents: proTypeDropdownOpen ? 'auto' : 'none' }}""",
       """{proSheetMounted && (
        <div
          className="chat-sheet-backdrop"
          style={{ opacity: proTypeDropdownOpen ? 1 : 0, pointerEvents: proTypeDropdownOpen ? 'auto' : 'none' }}
          aria-hidden="true"
          onClick={() => setProTypeDropdownOpen(false)}
        />
        )}
{proSheetMounted && (
        <div
          className="chat-sheet-wrap"
          style={{ transform: proTypeDropdownOpen ? 'translateY(0)' : 'translateY(110%)', pointerEvents: proTypeDropdownOpen ? 'auto' : 'none' }}""")

# handles gone (3 JSX instances)
rep(C, '            <div className="chat-dd-handle" />\n', '', want=3)

# tiles monochrome (3 sheet instances)
rep(C, "style={{ background: m.tint }}", "style={{ background: '#1a1a1a' }}", want=3)

# card CSS → Ghost (transparent, no border, no radius, no shadow; safe-area padding)
rep(C, """        .chat-dd-card {
          position: static;
          width: 100%;
          max-width: 500px;
          margin: 0 auto;
          background: #111111;
          border-top: 1px solid rgba(255,255,255,0.08);
          border-left: 0;
          border-right: 0;
          border-bottom: 0;
          border-radius: 28px 28px 0 0;
          box-shadow: 0 -8px 40px rgba(0,0,0,0.55);
          padding: 18px 20px 22px;
          overflow: hidden;
        }
        .chat-dd-handle {
          width: 40px;
          height: 4px;
          border-radius: 2px;
          background: #2e2e2e;
          margin: 0 auto 16px;
        }""",
       """        .chat-dd-card {
          /* v5.36.0 Ghost Sheet: the drawer itself is invisible — no card
             surface, no border, no radius, no shadow. Content sits directly
             on the dimmed backdrop; items carry their own neutral surfaces. */
          position: static;
          width: 100%;
          max-width: 500px;
          margin: 0 auto;
          background: transparent;
          border: 0;
          box-shadow: none;
          padding: 18px 20px calc(22px + env(safe-area-inset-bottom));
          overflow: hidden;
        }""")

# backdrop CSS for the menus
rep(C, """        .chat-sheet-wrap {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 9997;
          transition: transform 300ms cubic-bezier(0, 0, 0.2, 1);
        }""",
       """        .chat-sheet-wrap {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 9997;
          transition: transform 300ms cubic-bezier(0, 0, 0.2, 1);
        }

        /* v5.36.0 — Ghost Sheet backdrop: dark + subtle blur, fades with the
           sheet's slide. Sits below the sheet wrapper, dismisses on tap. */
        .chat-sheet-backdrop {
          position: fixed;
          inset: 0;
          z-index: 9996;
          background: rgba(0, 0, 0, 0.6);
          backdrop-filter: blur(2px);
          -webkit-backdrop-filter: blur(2px);
          transition: opacity 300ms cubic-bezier(0, 0, 0.2, 1);
        }""")

# Escape dismissal for the three menus (§6)
rep(C, """    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [focusDropdownOpen])""",
       """    document.addEventListener('mousedown', handleClick)
    function onKey(e) { if (e.key === 'Escape') setFocusDropdownOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', handleClick); document.removeEventListener('keydown', onKey) }
  }, [focusDropdownOpen])""")
rep(C, """    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [proTypeDropdownOpen])""",
       """    document.addEventListener('mousedown', handleClick)
    function onKey(e) { if (e.key === 'Escape') setProTypeDropdownOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', handleClick); document.removeEventListener('keydown', onKey) }
  }, [proTypeDropdownOpen])""")
rep(C, """    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [modelChipDropdownOpen])""",
       """    document.addEventListener('mousedown', handleClick)
    function onKey(e) { if (e.key === 'Escape') setModelChipDropdownOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', handleClick); document.removeEventListener('keydown', onKey) }
  }, [modelChipDropdownOpen])""")

# ── C. Artifact mobile overlay: invisible sheet, viewer keeps its surface ──
rep(C, '<div className="absolute inset-x-0 bottom-0 top-12 bg-[#0a0a0a] border-t border-white/10 rounded-t-[28px] overflow-hidden">',
       '<div className="absolute inset-x-0 bottom-0 top-12 overflow-hidden">')

# ── D. Live Terminal: specialised technical surface kept, chrome gone ──
rep(G, 'className="mx-auto w-full max-w-4xl rounded-t-[28px] overflow-hidden border-t border-white/10"',
       'className="mx-auto w-full max-w-4xl overflow-hidden"')
rep(G, "style={{ background: '#0d0d0d', boxShadow: '0 -8px 40px rgba(0,0,0,0.55)' }}",
       "style={{ background: '#0d0d0d' }}")

# ── E. Browser drawers: Ghost ──
rep(B, '<div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(null)} />',
       '<div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={() => setDrawer(null)} />')
rep(B, '<div className="absolute left-0 right-0 bottom-0 max-h-[70%] flex flex-col rounded-t-2xl bg-[#131313] border-t border-[#2e2e2e] shadow-2xl shadow-black/70">',
       '<div className="absolute left-0 right-0 bottom-0 max-h-[70%] flex flex-col">')

# ── F. Workspace: spacious near-full-screen; mobile Ghost, desktop card kept ──
rep(W, '<div className="relative w-full sm:max-w-3xl mx-0 sm:mx-4 mb-0 sm:mb-8 h-[92dvh] sm:h-[80dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#0d0d0d] border border-[#262626] shadow-2xl shadow-black/70 overflow-hidden">',
       '<div className="relative w-full sm:max-w-3xl mx-0 sm:mx-4 mb-0 sm:mb-8 h-[92dvh] sm:h-[80dvh] flex flex-col rounded-none sm:rounded-2xl bg-transparent sm:bg-[#0d0d0d] border-0 sm:border sm:border-[#262626] shadow-none sm:shadow-2xl overflow-hidden">')

print('OK v5.36.0 Ghost Sheet applied')
