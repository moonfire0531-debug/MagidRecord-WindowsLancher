/* SPDX-License-Identifier: GPL-3.0-only */
import {
  CALLBACK_CHANNELS,
  getCommandDescriptor,
  VALID_COMMAND_BUCKETS,
  type CallbackChannelName,
  type CommandBucketId,
  type GlobalHookName,
} from './codes';
import { formatGameCommand, parseGameCommand, type ParsedGameCommand } from './parser';

export type CommandHandler = (cmd: ParsedGameCommand) => void;
export type CommandObserverFn = (cmd: ParsedGameCommand) => void;
export type AuditObserverFn = (cmd: ParsedGameCommand, handled: boolean) => void;

export interface CommandLogEntry {
  readonly timestamp: number;
  readonly code: number;
  readonly bucket: number;
  readonly name: string;
  readonly codeStr: string;
  readonly payloadPreview: string;
  readonly handled: boolean;
  readonly observerHits: number;
  readonly internal: boolean;
}

export type CallbackDispatchEvent =
  | {
      readonly kind: 'channel';
      readonly channel: CallbackChannelName;
      readonly selector: string;
      readonly eventName: string;
      readonly hasArg: boolean;
      readonly arg?: unknown;
    }
  | {
      readonly kind: 'hook';
      readonly hook: GlobalHookName;
      readonly value: unknown;
    }
  | {
      readonly kind: 'custom';
      readonly callbackName: string;
      readonly hasArg: boolean;
      readonly arg?: unknown;
    };

export type CallbackSink = (event: CallbackDispatchEvent) => void;

interface ObserverEntry {
  readonly id: string;
  readonly receivers: Map<number, CommandObserverFn>;
}

/**
 * Native-faithful `game:` command bus replicating `web::CommandManager::executeCommand` (0xd09578):
 * - 8 valid buckets (`0, 1, 2, 3, 4, 5, 6, 10`). Commands outside valid buckets are silently dropped
 *   and DO NOT notify CommandObservers.
 * - Stage 1: invokes exact code handler or bucket handler (missing code inside a valid bucket is a silent no-op).
 * - Stage 2: ALWAYS broadcasts to all registered `CommandObserver` instances even if Stage 1 had no handler
 *   (critical for code `394` `SCENE_FOCUS_EVENT_DUNGEON` and all 27 `observer_only` codes).
 * - Supports internal self-emitted commands (`emitInternal`, e.g. Display* -> `430` mini chara motion).
 */
export class CommandBus {
  private readonly handlers = new Map<number, CommandHandler>();
  private readonly bucketHandlers = new Map<CommandBucketId, CommandHandler>();
  private readonly commandObservers = new Set<ObserverEntry>();
  private readonly auditObservers = new Set<AuditObserverFn>();
  private readonly callbackSinks = new Set<CallbackSink>();
  private readonly log: CommandLogEntry[] = [];
  private readonly maxLog: number;

  constructor(maxLog = 300) {
    this.maxLog = maxLog;
  }

  /** Register a handler for a specific command code */
  public register(code: number, handler: CommandHandler): () => void {
    this.handlers.set(code, handler);
    return () => {
      if (this.handlers.get(code) === handler) {
        this.handlers.delete(code);
      }
    };
  }

  /** Register a fallback bucket-level handler (0, 1, 2, 3, 4, 5, 6, 10) */
  public registerBucket(bucket: CommandBucketId, handler: CommandHandler): () => void {
    this.bucketHandlers.set(bucket, handler);
    return () => {
      if (this.bucketHandlers.get(bucket) === handler) {
        this.bucketHandlers.delete(bucket);
      }
    };
  }

  /**
   * Register a scene/module CommandObserver matching `web::CommandSubject::addObserver`
   * + `web::CommandObserver::addReciverFunc`.
   * Returns an unsubscribe function (mirrors `~EmotionBoardView` removing observer first).
   */
  public addCommandObserver(
    id: string,
    receivers: Readonly<Record<number, CommandObserverFn>>
  ): () => void {
    const map = new Map<number, CommandObserverFn>();
    for (const [k, fn] of Object.entries(receivers)) {
      const code = Number(k);
      if (Number.isInteger(code) && typeof fn === 'function') {
        map.set(code, fn);
      }
    }
    const entry: ObserverEntry = { id, receivers: map };
    this.commandObservers.add(entry);
    return () => {
      this.commandObservers.delete(entry);
    };
  }

  /** Audit/logging observer notified for every dispatched command */
  public observe(observer: AuditObserverFn): () => void {
    this.auditObservers.add(observer);
    return () => this.auditObservers.delete(observer);
  }

  /** Register a sink that forwards Native -> WebView callbacks to the renderer */
  public onCallback(sink: CallbackSink): () => void {
    this.callbackSinks.add(sink);
    return () => this.callbackSinks.delete(sink);
  }

  /** Emit a callback on one of the 8 jQuery DOM channels or a dynamic callback name */
  public emitCallback(callbackName: string, ...args: unknown[]): CallbackDispatchEvent {
    const hasArg = args.length > 0;
    const arg = hasArg ? args[0] : undefined;
    const known = (CALLBACK_CHANNELS as Record<string, (typeof CALLBACK_CHANNELS)[CallbackChannelName] | undefined>)[
      callbackName
    ];
    const event: CallbackDispatchEvent = known
      ? {
          kind: 'channel',
          channel: known.channel,
          selector: known.selector,
          eventName: known.eventName,
          hasArg,
          arg,
        }
      : {
          kind: 'custom',
          callbackName,
          hasArg,
          arg,
        };
    for (const sink of this.callbackSinks) {
      try {
        sink(event);
      } catch {
        // Isolate callback sink failures
      }
    }
    return event;
  }

  /** Emit one of the 5 direct global JS hooks (`g_sns`, `appVersionGet`, `fontDataGet`, `setDeviceInfo`, `locationHash`) */
  public emitGlobalHook(hook: GlobalHookName, value: unknown): CallbackDispatchEvent {
    const event: CallbackDispatchEvent = { kind: 'hook', hook, value };
    for (const sink of this.callbackSinks) {
      try {
        sink(event);
      } catch {
        // Isolate callback sink failures
      }
    }
    return event;
  }

  /** Internal command emission matching `web::CommandManager::createCommandMessage` (e.g. Display* -> 430) */
  public emitInternal(code: number, payload?: unknown): ParsedGameCommand {
    return this.dispatch(formatGameCommand(code, payload), { internal: true });
  }

  public dispatch(rawCmd: string, options?: { internal?: boolean }): ParsedGameCommand {
    const cmd = parseGameCommand(rawCmd, options);
    let handled = false;
    let observerHits = 0;

    // Native rule: only valid buckets (0,1,2,3,4,5,6,10) execute & broadcast observers
    if (VALID_COMMAND_BUCKETS.has(cmd.bucket)) {
      // Stage 1: bucket / exact handler
      const exactHandler = this.handlers.get(cmd.code);
      if (exactHandler) {
        handled = true;
        exactHandler(cmd);
      } else {
        const bucketHandler = this.bucketHandlers.get(cmd.bucket as CommandBucketId);
        if (bucketHandler) {
          handled = true;
          bucketHandler(cmd);
        }
      }

      // Stage 2: ALWAYS broadcast to all CommandObservers (never short-circuit on missing mFuncMap)
      for (const entry of Array.from(this.commandObservers)) {
        const recv = entry.receivers.get(cmd.code);
        if (recv) {
          observerHits += 1;
          handled = true;
          try {
            recv(cmd);
          } catch {
            // Isolate observer exceptions
          }
        }
      }
    }

    const desc = getCommandDescriptor(cmd.code);
    this.log.push({
      timestamp: cmd.timestamp,
      code: cmd.code,
      bucket: cmd.bucket,
      name: desc?.name ?? 'UNKNOWN',
      codeStr: cmd.codeStr,
      payloadPreview: cmd.payloadRaw.slice(0, 240),
      handled,
      observerHits,
      internal: cmd.internal,
    });
    if (this.log.length > this.maxLog) {
      this.log.shift();
    }

    for (const obs of this.auditObservers) {
      try {
        obs(cmd, handled);
      } catch {
        // Never allow audit observer errors to break game flow
      }
    }

    return cmd;
  }

  public getLog(): readonly CommandLogEntry[] {
    return this.log;
  }

  public clearLog(): void {
    this.log.length = 0;
  }
}
