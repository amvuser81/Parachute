import { useEffect, useRef, useState, type DragEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { bridge } from './lib/native';
import { MAX_SKILL_FILE_BYTES, parseSkillJson } from './lib/skills';
import {
  FREEBUFF_FEATURE_LINE,
  stepLabelForSkill,
  splitPhrases,
  type TeachAction,
  type TeachUiState,
} from './lib/teach';
import './teach.css';

type ImportMsg = { kind: 'ok' | 'err'; text: string } | null;

function stageLabel(stage: string | undefined): string {
  switch (stage) {
    case 'waiting':
      return 'Waiting for Freebuff';
    case 'recording':
      return 'Recording';
    case 'review':
      return 'Workflow approved';
    case 'copy':
      return 'Teach with Freebuff';
    default:
      return 'Teach mode';
  }
}

export default function TeachApp() {
  const [state, setState] = useState<TeachUiState | null>(null);
  const [name, setName] = useState('');
  const [phrasesText, setPhrasesText] = useState('');
  const [detailsMsg, setDetailsMsg] = useState('');
  const [importMsg, setImportMsg] = useState<ImportMsg>(null);
  const [pasteText, setPasteText] = useState('');
  const [skillsDir, setSkillsDir] = useState('');
  const [dragging, setDragging] = useState(false);
  const draftIdRef = useRef('');
  const savingDetailsRef = useRef(false);

  useEffect(() => {
    const b = bridge;
    if (!b) return;
    let alive = true;
    const off = b.onTeachState((next) => {
      if (alive) setState(next);
    });
    b.teachGetState().then(
      (s) => {
        if (alive && s) setState((prev) => prev ?? s);
      },
      () => {},
    );
    b.appInfo().then(
      (info) => {
        if (alive) setSkillsDir(info.skillsDir || '');
      },
      () => {},
    );
    return () => {
      alive = false;
      off();
    };
  }, []);

  useEffect(() => {
    const d = state?.draft;
    if (!d) return;
    if (draftIdRef.current !== d.id || (!d.saved && draftIdRef.current === '')) {
      draftIdRef.current = d.id;
      setName(d.name);
      setPhrasesText(d.phrases.join(', '));
      setDetailsMsg('');
    }
  }, [state?.draft?.id, state?.draft?.name, state?.draft?.phrases]);

  useEffect(() => {
    const d = state?.draft;
    if (!d) return;
    if (d.saved && draftIdRef.current === d.id) {
      // Keep fields in sync after a save from another window or after approval.
      setName((prev) => (prev.trim() ? prev : d.name));
    }
  }, [state?.draft?.saved, state?.draft?.id, state?.draft?.name]);

  useEffect(() => {
    const d = state?.draft;
    if (!d || !savingDetailsRef.current) return;
    if (d.name === name.trim() && d.phrases.join('|') === splitPhrases(phrasesText).join('|')) {
      savingDetailsRef.current = false;
      setDetailsMsg(d.saved ? 'Saved details.' : 'Details updated.');
    }
  }, [state?.draft?.name, state?.draft?.phrases, state?.draft?.saved, name, phrasesText]);

  if (!bridge) {
    return (
      <div className="teach-app">
        <main className="teach-body">
          <section className="teach-card">
            <h1>Teach Parachute with Freebuff</h1>
            <p>Open the installed Parachute Windows app to use teach mode.</p>
          </section>
        </main>
      </div>
    );
  }

  const draft = state?.draft;
  const skills = state?.skills || [];
  const template = state?.template || '';
  const steps = draft?.steps || [];

  function send(action: TeachAction) {
    bridge?.teachAction(action);
  }

  function copyTemplate() {
    send({ type: 'copy-template' });
  }

  function saveDetails() {
    const phrases = splitPhrases(phrasesText);
    if (!name.trim()) {
      setDetailsMsg('Enter a task name first.');
      return;
    }
    if (!phrases.length) {
      setDetailsMsg('Enter at least one voice phrase.');
      return;
    }
    savingDetailsRef.current = true;
    setDetailsMsg('Saving details…');
    send({ type: 'save-details', name: name.trim().slice(0, 80), phrases });
  }

  async function installText(text: string, sourceLabel: string): Promise<boolean> {
    const parsed = parseSkillJson(text);
    if (!parsed.ok) {
      setImportMsg({ kind: 'err', text: `Could not install ${sourceLabel}: ${parsed.error}` });
      bridge?.log(`skill import parse failed (${sourceLabel}): ${parsed.error}`);
      return false;
    }
    const res = await bridge?.saveSkill(parsed.skill);
    if (!res || !res.ok) {
      const err = (res && res.error) || 'Could not save the skill.';
      setImportMsg({ kind: 'err', text: `Could not install ${sourceLabel}: ${err}` });
      bridge?.log(`skill import save failed: ${err}`);
      return false;
    }
    const installed = res.skill || parsed.skill;
    setImportMsg({
      kind: 'ok',
      text: `Installed "${installed.name}". Say "${installed.phrases[0]}" to run it.`,
    });
    bridge?.log(`skill imported via teach window: ${installed.id} (${installed.steps.length} steps)`);
    send({ type: 'install-skill', skill: installed });
    return true;
  }

  async function importFile() {
    const r = await bridge?.importSkillDialog();
    if (!r || r.cancelled) return;
    if (!r.ok || !r.text) {
      setImportMsg({ kind: 'err', text: r.error || 'Could not read that file.' });
      return;
    }
    const label = (r.path || 'file').split(/[\\/]/).pop() || 'file';
    await installText(r.text, label);
  }

  async function installPasted() {
    const t = pasteText.trim();
    if (!t) return;
    const ok = await installText(t, 'pasted text');
    if (ok) setPasteText('');
  }

  function onDropFile(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (file.size > MAX_SKILL_FILE_BYTES) {
      setImportMsg({ kind: 'err', text: 'That file is too large. Skill files must be under 300 KB.' });
      return;
    }
    file.text().then(
      (text) => installText(text, file.name),
      () => setImportMsg({ kind: 'err', text: 'Could not read that file.' }),
    );
  }

  return (
    <div
      className={`teach-app${dragging ? ' is-dragging' : ''}`}
      data-pa="teach.window"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDropFile}
    >
      <header className="teach-top">
        <div className="teach-brand">
          <span className="teach-orb" aria-hidden="true" />
          <span className="teach-brand-name">Parachute</span>
          <span className="teach-brand-sep">/</span>
          <span className="teach-brand-sub">Teach with Freebuff</span>
        </div>
        <div className="teach-winbtns">
          <button type="button" className="teach-done" onClick={() => send({ type: 'finish' })} data-pa="teach.finish">
            Done
          </button>
          <button type="button" className="teach-x" onClick={() => send({ type: 'close' })} aria-label="Close teach window" data-pa="teach.close">
            ✕
          </button>
        </div>
      </header>

      <main className="teach-body">
        <section className="teach-hero">
          <div className="teach-kicker">
            Teach Parachute new tasks with Freebuff
            <span className="teach-badge" data-pa="teach.stage">{stageLabel(state?.stage)}</span>
          </div>
          <h1 data-pa="teach.instruction">Copy this text into a new chat on Freebuff, answer all its questions as thoroughly as possible.</h1>
          <p className="teach-feature">{FREEBUFF_FEATURE_LINE}</p>
        </section>

        <div className="teach-grid">
          <section className="teach-card teach-template-card">
            <div className="teach-card-head">
              <h2>1. Paste the mission into Freebuff</h2>
            </div>
            <p className="teach-note" data-pa="teach.direct-note">
              Parachute loads the mission text onto your clipboard. Paste it into a new chat on Freebuff. It starts with <code>/mission</code>, so Freebuff works on its own, reads Parachute's skill-writing guide on GitHub, and writes the skill file directly into your Parachute skills folder. Do not copy JSON out of Freebuff. Parachute waits for Freebuff to finish, then speaks a confirmation when the new skill arrives. The text updates when you record or edit the task.
            </p>
            {skillsDir ? (
              <div className="teach-path" data-pa="teach.skills-dir">
                Freebuff writes to: <code>{skillsDir}</code>
              </div>
            ) : null}
            {state?.clipboardMsg ? (
              <div className="teach-flash" data-pa="teach.clipboard-msg">
                {state.clipboardMsg}
              </div>
            ) : null}
            {state?.mission ? (
              <div
                className={state.mission.status === 'finished' ? 'teach-ok' : 'teach-flash'}
                data-pa="teach.mission"
                data-status={state.mission.status}
              >
                {state.mission.status === 'finished'
                  ? state.mission.via === 'manual'
                    ? `Manual import finished. "${state.mission.skillName}" is installed. Say "${state.mission.phrase}" to run it.`
                    : `Freebuff finished. "${state.mission.skillName}" is installed. Say "${state.mission.phrase}" to run it.`
                  : 'Waiting for Freebuff to finish and write the skill file…'}
              </div>
            ) : null}
            <div className="teach-actions">
              <button type="button" className="teach-primary" onClick={copyTemplate} data-pa="teach.copy">
                Copy text for Freebuff
              </button>
              <button type="button" onClick={() => send({ type: 'open-link' })} data-pa="teach.open-link">
                Open Freebuff again
              </button>
            </div>
            <textarea className="teach-template" readOnly value={template} data-pa="teach.template" spellCheck={false} aria-label="Mission text to paste into Freebuff" />
          </section>

          <aside className="teach-side">
            <section className="teach-card">
              <h2>2. Record the workflow</h2>
              <p className="teach-note">
                Parachute says: “Please speak or click on the area that needs to be interacted with, when I have recorded this path I will say "Proceed".” Keep going until you tap <strong>Approve this workflow</strong>.
              </p>
              <div className="teach-actions">
                <button type="button" className="teach-primary" onClick={() => send({ type: 'start-recording' })} data-pa="teach.record">
                  {steps.length ? 'Record again' : 'Record task steps'}
                </button>
              </div>
              {state?.recordingStatus ? <div className="teach-flash">{state.recordingStatus}</div> : null}
            </section>

            <section className="teach-card">
              <h2>Workflow details</h2>
              {draft?.saved ? (
                <div className="teach-ok" data-pa="teach.saved">
                  Approved and saved as a local skill. Say “{draft.phrases[0] || draft.name}” to run it.
                </div>
              ) : (
                <p className="teach-note">Approve the workflow in the recorder to save it as a local skill. You can also edit these details after that.</p>
              )}
              <label className="teach-field">
                <span>Task name</span>
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} data-pa="teach.name" />
              </label>
              <label className="teach-field">
                <span>Voice phrases (comma separated)</span>
                <input type="text" value={phrasesText} onChange={(e) => setPhrasesText(e.target.value)} maxLength={500} data-pa="teach.phrases" />
              </label>
              <div className="teach-actions">
                <button type="button" onClick={saveDetails} data-pa="teach.save-details">
                  Save details
                </button>
                {detailsMsg ? <span className="teach-flash">{detailsMsg}</span> : null}
              </div>
            </section>
          </aside>
        </div>

        <section className="teach-card">
          <h2>3. Manual import (backup and shared skills)</h2>
          <p className="teach-note">
            Freebuff normally writes the skill file directly into the skills folder above, and Parachute detects it automatically. Use this section only if Freebuff cannot write the file, or to import a skill shared by someone else. You can pick a <code>.json</code> file, paste the JSON or a Freebuff reply below, or drag the file onto this window. Importing a skill with the same id updates the installed skill.
          </p>
          <div className="teach-actions">
            <button type="button" className="teach-primary" onClick={importFile} data-pa="teach.import-file">
              Import skill file…
            </button>
            <button type="button" onClick={() => bridge?.openSkillsFolder()} data-pa="teach.open-folder">
              Open skills folder
            </button>
            {skillsDir ? <span className="teach-path">{skillsDir}</span> : null}
          </div>
          <textarea
            className="teach-paste"
            placeholder="Or paste the skill JSON (or the whole Freebuff reply) here…"
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            spellCheck={false}
            data-pa="teach.paste"
            aria-label="Paste a skill JSON"
          />
          <div className="teach-actions">
            <button type="button" onClick={installPasted} disabled={!pasteText.trim()} data-pa="teach.install-paste">
              Install pasted skill
            </button>
            {importMsg ? (
              <span className={importMsg.kind === 'err' ? 'teach-err' : 'teach-ok'} data-pa="teach.import-msg">
                {importMsg.text}
              </span>
            ) : null}
          </div>
        </section>

        <section className="teach-card">
          <h2>Recorded workflow ({steps.length} step{steps.length === 1 ? '' : 's'})</h2>
          {steps.length ? (
            <ol className="teach-step-list" data-pa="teach.steps">
              {steps.map((s, i) => (
                <li key={i}>
                  <span className="teach-step-num">{i + 1}</span>
                  <span>{stepLabelForSkill(s)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="teach-note">No steps recorded yet. Select <strong>Record task steps</strong> above to click or speak the path.</p>
          )}
        </section>

        <section className="teach-card">
          <h2>Installed skills ({skills.length})</h2>
          {skills.length ? (
            <div className="teach-skills" data-pa="teach.skills">
              {skills.map((s) => (
                <div className="teach-skill" key={s.id}>
                  <div className="teach-skill-top">
                    <strong>{s.name}</strong>
                    <span className="teach-skill-id">{s.id}</span>
                  </div>
                  <div className="teach-skill-meta">
                    Say: {s.phrases.map((p) => `“${p}”`).join(', ')} · {s.steps.length} step{s.steps.length === 1 ? '' : 's'} · {s.source}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="teach-note">No skills installed yet. Approved workflows and imported JSON skills appear here.</p>
          )}
        </section>

        <footer className="teach-foot">
          Approved workflows and Freebuff-written skill files are saved on this computer in the skills folder. Parachute detects new skill files automatically and speaks an audible confirmation. Parachute checks every click, text target and verify step with an internal confidence score before it acts. Low-confidence steps stop the task and offer teach mode instead of guessing.
        </footer>
      </main>
    </div>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) createRoot(rootEl).render(<TeachApp />);
