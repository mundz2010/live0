import assert from "node:assert/strict";
import test from "node:test";
import { applySnakeAction, createInitialSnake, setSnakeDirection, stepSnake } from "./snake";

test("snake advances only while running", () => {
  const idle = createInitialSnake();
  assert.equal(stepSnake(idle), idle);
  const running = applySnakeAction(idle, { type: "start" });
  assert.deepEqual(stepSnake(running).snake[0], { x: running.snake[0].x + 1, y: running.snake[0].y });
});

test("pause, resume and reset are explicit transitions", () => {
  const initial = createInitialSnake();
  const running = applySnakeAction(initial, { type: "start" });
  const paused = applySnakeAction(running, { type: "pause" });
  assert.equal(paused.status, "paused");
  assert.equal(stepSnake(paused), paused);
  assert.equal(applySnakeAction(paused, { type: "resume" }).status, "running");
  assert.deepEqual(applySnakeAction(paused, { type: "reset" }), initial);
});

test("reverse direction is rejected and wall collision ends the game", () => {
  const initial = createInitialSnake(8, 8);
  const running = applySnakeAction(initial, { type: "start" });
  assert.equal(setSnakeDirection(running, { x: -1, y: 0 }), running);
  const atEdge = { ...running, snake: [{ x: 7, y: 3 }, ...running.snake.slice(1)], direction: { x: 1, y: 0 } };
  assert.equal(stepSnake(atEdge).status, "game_over");
});

test("mapped live actions are idempotent by event id", () => {
  const initial = createInitialSnake();
  const first = applySnakeAction(initial, { type: "bonus", amount: 4 }, "evt-1");
  const duplicate = applySnakeAction(first, { type: "bonus", amount: 4 }, "evt-1");
  assert.equal(first.score, 4);
  assert.equal(duplicate.score, 4);
});
