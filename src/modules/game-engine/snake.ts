export type Point = { x: number; y: number };
export type SnakeStatus = "idle" | "running" | "paused" | "stopped" | "game_over" | "victory";
export type SnakeState = {
  width: number;
  height: number;
  snake: Point[];
  direction: Point;
  food: Point;
  score: number;
  status: SnakeStatus;
  speed: number;
  growthQueue: number;
  lastEventId?: string;
};

export type SnakeAction =
  | { type: "spawn_food" }
  | { type: "bonus"; amount?: number }
  | { type: "win" }
  | { type: "lose" }
  | { type: "start" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "stop" }
  | { type: "reset" };

export function createInitialSnake(width = 24, height = 14, speed = 7): SnakeState {
  const centerX = Math.floor(width / 2);
  const centerY = Math.floor(height / 2);
  return {
    width,
    height,
    snake: [{ x: centerX, y: centerY }, { x: centerX - 1, y: centerY }, { x: centerX - 2, y: centerY }],
    direction: { x: 1, y: 0 },
    food: { x: Math.max(0, width - 3), y: Math.max(0, height - 3) },
    score: 0,
    status: "idle",
    speed: Math.max(3, Math.min(15, speed)),
    growthQueue: 0,
  };
}

export function setSnakeDirection(state: SnakeState, direction: Point): SnakeState {
  if (Math.abs(direction.x) + Math.abs(direction.y) !== 1) return state;
  if (state.direction.x + direction.x === 0 && state.direction.y + direction.y === 0) return state;
  return { ...state, direction };
}

function nextFood(state: SnakeState, occupied: Point[]): Point {
  const free: Point[] = [];
  for (let y = 0; y < state.height; y += 1) {
    for (let x = 0; x < state.width; x += 1) {
      if (!occupied.some((point) => point.x === x && point.y === y)) free.push({ x, y });
    }
  }
  if (!free.length) return state.food;
  // Stable, evenly distributed selection keeps engine tests and recovery deterministic.
  return free[(state.score * 17 + occupied.length * 7) % free.length];
}

export function stepSnake(state: SnakeState): SnakeState {
  if (state.status !== "running") return state;
  const head = state.snake[0];
  const next = { x: head.x + state.direction.x, y: head.y + state.direction.y };
  const eats = next.x === state.food.x && next.y === state.food.y;
  const bodyToCheck = state.growthQueue > 0 || eats ? state.snake : state.snake.slice(0, -1);
  const hitWall = next.x < 0 || next.y < 0 || next.x >= state.width || next.y >= state.height;
  const hitBody = bodyToCheck.some((point) => point.x === next.x && point.y === next.y);
  if (hitWall || hitBody) return { ...state, status: "game_over" };
  const snake = [next, ...state.snake];
  let growthQueue = state.growthQueue;
  if (eats) growthQueue += 1;
  if (growthQueue > 0) growthQueue -= 1;
  else snake.pop();
  const score = state.score + (eats ? 1 : 0);
  const nextState: SnakeState = { ...state, snake, score, growthQueue };
  if (eats) nextState.food = nextFood(nextState, snake);
  if (snake.length >= state.width * state.height) nextState.status = "victory";
  return nextState;
}

export function applySnakeAction(state: SnakeState, action: SnakeAction, eventId?: string): SnakeState {
  if (eventId && state.lastEventId === eventId) return state;
  let next: SnakeState;
  switch (action.type) {
    case "start":
      next = { ...state, status: "running" };
      break;
    case "pause":
      next = state.status === "running" ? { ...state, status: "paused" } : state;
      break;
    case "resume":
      next = state.status === "paused" ? { ...state, status: "running" } : state;
      break;
    case "stop":
      next = { ...state, status: "stopped" };
      break;
    case "reset":
      next = createInitialSnake(state.width, state.height, state.speed);
      break;
    case "spawn_food": {
      const food = nextFood({ ...state, score: state.score + 1 }, state.snake);
      next = { ...state, food, growthQueue: state.growthQueue + 1 };
      break;
    }
    case "bonus": {
      const amount = Math.max(1, Math.min(100, Math.floor(action.amount ?? 3)));
      next = { ...state, score: state.score + amount, growthQueue: state.growthQueue + amount };
      break;
    }
    case "win":
      next = { ...state, status: "victory" };
      break;
    case "lose":
      next = { ...state, status: "game_over" };
      break;
    default: {
      const exhaustive: never = action;
      return exhaustive;
    }
  }
  return eventId ? { ...next, lastEventId: eventId } : next;
}

export function configureSnake(state: SnakeState, input: { speed?: number }): SnakeState {
  if (input.speed === undefined || !Number.isFinite(input.speed)) return state;
  return { ...state, speed: Math.max(3, Math.min(15, Math.round(input.speed))) };
}
