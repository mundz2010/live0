"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, RotateCcw, Square } from "lucide-react";
import { applySnakeAction, configureSnake, createInitialSnake, setSnakeDirection, stepSnake, type Point, type SnakeAction, type SnakeState } from "@/modules/game-engine/snake";

type FeedEvent = { id: string; details: unknown };
type Props = {
  gameId: string | null;
  authenticated: boolean;
  incomingEvents: FeedEvent[];
  restoredSession?: { id: string; settings: unknown; status: string } | null;
  onToast: (message: string, kind?: "success" | "error" | "info") => void;
};

function parseRestoredState(settings: unknown): SnakeState | null {
  if (!settings || typeof settings !== "object" || !("gameState" in settings)) return null;
  const state = (settings as { gameState?: unknown }).gameState;
  if (!state || typeof state !== "object") return null;
  const candidate = state as Partial<SnakeState>;
  if (typeof candidate.width !== "number" || typeof candidate.height !== "number" || !Array.isArray(candidate.snake) || !candidate.direction || !candidate.food || typeof candidate.score !== "number" || typeof candidate.speed !== "number") return null;
  if (!candidate.snake.every((point) => point && typeof point.x === "number" && typeof point.y === "number")) return null;
  if (!["idle", "running", "paused", "stopped", "game_over", "victory"].includes(String(candidate.status))) return null;
  return { ...createInitialSnake(candidate.width, candidate.height, candidate.speed), ...candidate } as SnakeState;
}

function actionFrom(value: unknown): SnakeAction | null {
  if (!value || typeof value !== "object" || !("type" in value)) return null;
  const action = value as { type?: string; amount?: number };
  if (action.type === "spawn_food" || action.type === "win" || action.type === "lose") return { type: action.type };
  if (action.type === "bonus") return { type: "bonus", amount: action.amount };
  return null;
}

export function SnakeArena({ gameId, authenticated, incomingEvents, restoredSession, onToast }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const processedEvents = useRef(new Set<string>());
  const [state, setState] = useState<SnakeState>(() => createInitialSnake());
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<"easy" | "normal" | "hard">("normal");

  useEffect(() => {
    if (!restoredSession) return;
    setSessionId(restoredSession.id);
    const recovered = parseRestoredState(restoredSession.settings);
    if (recovered) {
      setState({ ...recovered, status: restoredSession.status === "paused" ? "paused" : recovered.status });
      onToast("Saved game snapshot restored.", "success");
    }
  }, [restoredSession, onToast]);

  useEffect(() => {
    if (state.status !== "running") return;
    const interval = window.setInterval(() => setState((current) => stepSnake(current)), Math.max(65, Math.round(1000 / state.speed)));
    return () => window.clearInterval(interval);
  }, [state.status, state.speed]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const width = canvas.width;
    const height = canvas.height;
    const cell = Math.floor(Math.min(width / state.width, height / state.height));
    const left = Math.floor((width - cell * state.width) / 2);
    const top = Math.floor((height - cell * state.height) / 2);
    context.fillStyle = "#080c17";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#0b1220";
    context.fillRect(left, top, cell * state.width, cell * state.height);
    context.strokeStyle = "rgba(137,163,194,.07)";
    context.lineWidth = 1;
    for (let x = 0; x <= state.width; x += 1) {
      context.beginPath(); context.moveTo(left + x * cell, top); context.lineTo(left + x * cell, top + state.height * cell); context.stroke();
    }
    for (let y = 0; y <= state.height; y += 1) {
      context.beginPath(); context.moveTo(left, top + y * cell); context.lineTo(left + state.width * cell, top + y * cell); context.stroke();
    }
    context.fillStyle = "#ff7a57";
    context.beginPath();
    context.arc(left + state.food.x * cell + cell / 2, top + state.food.y * cell + cell / 2, cell * 0.32, 0, Math.PI * 2);
    context.fill();
    state.snake.forEach((part, index) => {
      const inset = Math.max(2, cell * 0.09);
      context.fillStyle = index === 0 ? "#c6ff64" : `rgba(139, 211, 104, ${Math.max(.4, .94 - index * .025)})`;
      context.beginPath();
      context.roundRect(left + part.x * cell + inset, top + part.y * cell + inset, cell - inset * 2, cell - inset * 2, cell * 0.22);
      context.fill();
    });
    if (state.status !== "running") {
      context.fillStyle = "rgba(5, 8, 17, .61)";
      context.fillRect(left, top, cell * state.width, cell * state.height);
      context.textAlign = "center";
      context.fillStyle = "#f4f7fb";
      context.font = "600 20px Inter, system-ui, sans-serif";
      const title = state.status === "idle" ? "Ready when you are" : state.status === "paused" ? "Game paused" : state.status === "game_over" ? "Run ended" : state.status === "victory" ? "Arena cleared" : "Game stopped";
      context.fillText(title, width / 2, height / 2);
      context.fillStyle = "#aab8ca";
      context.font = "13px Inter, system-ui, sans-serif";
      context.fillText(state.status === "idle" ? "Press start or use the play button" : `Score ${state.score} · press reset for another run`, width / 2, height / 2 + 25);
    }
  }, [state]);

  useEffect(() => {
    if (!incomingEvents.length) return;
    setState((current) => {
      let next = current;
      for (const event of incomingEvents) {
        if (processedEvents.current.has(event.id)) continue;
        processedEvents.current.add(event.id);
        if (processedEvents.current.size > 400) processedEvents.current.clear();
        if (!event.details || typeof event.details !== "object") continue;
        const details = event.details as { gameId?: string; action?: unknown; eventId?: string };
        if (details.gameId !== gameId) continue;
        const action = actionFrom(details.action);
        if (action) next = applySnakeAction(next, action, details.eventId || event.id);
      }
      return next;
    });
  }, [incomingEvents, gameId]);

  useEffect(() => {
    if (!sessionId || !authenticated) return;
    const timer = window.setInterval(() => {
      void fetch("/api/live-sessions", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: sessionId, action: "snapshot", state }) });
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [sessionId, authenticated, state]);

  const updateSession = useCallback(async (action: "pause" | "resume" | "stop") => {
    if (!sessionId || !authenticated) return;
    const response = await fetch("/api/live-sessions", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: sessionId, action }) });
    if (!response.ok) onToast("Game state changed locally, but session sync failed.", "error");
    if (action === "stop" && response.ok) setSessionId(null);
  }, [authenticated, onToast, sessionId]);

  const start = useCallback(async () => {
    let base = state;
    if (["game_over", "victory", "stopped"].includes(state.status)) base = createInitialSnake(state.width, state.height, state.speed);
    setState(applySnakeAction(base, { type: "start" }));
    if (!sessionId && authenticated && gameId) {
      const response = await fetch("/api/live-sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gameId }) });
      const result = await response.json().catch(() => ({})) as { sessionId?: string; error?: string };
      if (response.ok && result.sessionId) setSessionId(result.sessionId);
      else onToast(result.error || "Game started locally; session was not saved.", "error");
    }
  }, [authenticated, gameId, onToast, sessionId, state]);

  const pauseOrResume = useCallback(() => {
    if (state.status === "running") {
      setState((current) => applySnakeAction(current, { type: "pause" }));
      void updateSession("pause");
    } else if (state.status === "paused") {
      setState((current) => applySnakeAction(current, { type: "resume" }));
      void updateSession("resume");
    }
  }, [state.status, updateSession]);

  const stop = useCallback(() => {
    if (!window.confirm("Stop this game session? The current run will no longer be active.")) return;
    setState((current) => applySnakeAction(current, { type: "stop" }));
    void updateSession("stop");
  }, [updateSession]);

  const reset = useCallback(() => setState((current) => createInitialSnake(current.width, current.height, current.speed)), []);

  const changeSpeed = (speed: number) => {
    setState((current) => configureSnake(current, { speed }));
    if (authenticated && gameId) void fetch(`/api/games/snake-live/config`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ speed, difficulty }) });
  };

  const move = (direction: Point) => setState((current) => setSnakeDirection(current, direction));
  const keyboardDirection = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("button,input,select,textarea")) return;
    const keys: Record<string, Point> = { ArrowUp: { x: 0, y: -1 }, w: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 }, s: { x: 0, y: 1 }, ArrowLeft: { x: -1, y: 0 }, a: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, d: { x: 1, y: 0 } };
    const direction = keys[event.key];
    if (direction) { event.preventDefault(); move(direction); }
  };

  useEffect(() => {
    window.addEventListener("keydown", keyboardDirection);
    return () => window.removeEventListener("keydown", keyboardDirection);
  });

  const statusLabel = state.status.replaceAll("_", " ");
  return (
    <section className="arena-panel panel">
      <div className="arena-heading">
        <div><div className="eyebrow"><span className="live-dot" /> GAME ENGINE · SNAKE LIVE</div><h2>Snake LIVE</h2><p>Collect apples, avoid the arena walls and map supported provider events to in-game actions.</p></div>
        <div className={`game-state-chip ${state.status === "running" ? "is-running" : ""}`}><span className="status-dot" /> {statusLabel}</div>
      </div>
      <div className="arena-grid">
        <div className="canvas-wrap">
          <canvas ref={canvasRef} width={720} height={420} aria-label={`Snake LIVE game board. Current score: ${state.score}.`} />
          <div className="canvas-hud"><span>ARENA / 01</span><span>COLLECT · GROW · SURVIVE</span></div>
        </div>
        <aside className="arena-controls">
          <div className="score-card"><span>RUN SCORE</span><strong>{state.score.toString().padStart(2, "0")}</strong><small>{state.snake.length} segments</small></div>
          <div className="control-group"><label htmlFor="snake-speed">Speed <b>{state.speed}</b></label><input id="snake-speed" type="range" min="3" max="15" value={state.speed} onChange={(event) => changeSpeed(Number(event.target.value))} /><div className="range-labels"><span>Steady</span><span>Turbo</span></div></div>
          <div className="control-group"><label htmlFor="snake-difficulty">Difficulty</label><select id="snake-difficulty" value={difficulty} onChange={(event) => setDifficulty(event.target.value as typeof difficulty)}><option value="easy">Easy</option><option value="normal">Normal</option><option value="hard">Hard</option></select><small>Difficulty is a local game setting.</small></div>
          <div className="arena-buttons"><button className="button button-primary" onClick={() => void start()}><Play size={16} /> {state.status === "paused" ? "Start / resume" : "Start game"}</button><button className="icon-button" onClick={pauseOrResume} disabled={!(["running", "paused"].includes(state.status))} aria-label={state.status === "paused" ? "Resume game" : "Pause game"}>{state.status === "paused" ? <Play size={16} /> : <Pause size={16} />}</button><button className="icon-button" onClick={reset} aria-label="Reset game"><RotateCcw size={16} /></button><button className="icon-button danger-icon" onClick={stop} disabled={state.status === "idle" || state.status === "stopped"} aria-label="Stop game"><Square size={15} /></button></div>
          <div className="touch-pad" aria-label="Touch controls"><button onClick={() => move({ x: 0, y: -1 })} aria-label="Move up"><ArrowUp size={18} /></button><div><button onClick={() => move({ x: -1, y: 0 })} aria-label="Move left"><ArrowLeft size={18} /></button><button onClick={() => move({ x: 0, y: 1 })} aria-label="Move down"><ArrowDown size={18} /></button><button onClick={() => move({ x: 1, y: 0 })} aria-label="Move right"><ArrowRight size={18} /></button></div></div>
          <p className="key-hint">Use WASD / arrow keys or touch controls.</p>
        </aside>
      </div>
      {!authenticated && <div className="inline-note"><span>●</span> Local play is available. Sign in to save settings and session snapshots; no LIVE provider is connected.</div>}
    </section>
  );
}
