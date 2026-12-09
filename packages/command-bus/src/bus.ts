/* SPDX-License-Identifier: GPL-3.0-only */
import { parseGameCommand, type ParsedGameCommand } from './parser';

export type CommandHandler = (cmd: ParsedGameCommand) => void;

export interface CommandLogEntry {
  readonly timestamp: number;
  readonly code: number;
  readonly codeStr: string;
  readonly payloadPreview: string;
  readonly handled: boolean;
}

export class CommandBus {
  private readonly handlers = new Map<number, CommandHandler>();
  private readonly observers = new Set<(cmd: ParsedGameCommand, handled: boolean) => void>();
  private readonly log: CommandLogEntry[] = [];
  private readonly maxLog: number;

  constructor(maxLog = 200) {
    this.maxLog = maxLog;
  }

  public register(code: number, handler: CommandHandler): () => void {
    this.handlers.set(code, handler);
    return () => {
      if (this.handlers.get(code) === handler) {
        this.handlers.delete(code);
      }
    };
  }

  public observe(observer: (cmd: ParsedGameCommand, handled: boolean) => void): () => void {
    this.observers.add(observer);
    return () => this.observers.delete(observer);
  }

  public dispatch(rawCmd: string): ParsedGameCommand {
    const cmd = parseGameCommand(rawCmd);
    const handler = this.handlers.get(cmd.code);
    const handled = Boolean(handler);
    if (handler) {
      handler(cmd);
    }

    this.log.push({
      timestamp: cmd.timestamp,
      code: cmd.code,
      codeStr: cmd.codeStr,
      payloadPreview: cmd.payloadRaw.slice(0, 240),
      handled,
    });
    if (this.log.length > this.maxLog) {
      this.log.shift();
    }

    for (const obs of this.observers) {
      try {
        obs(cmd, handled);
      } catch {
        // Never allow observer errors to break game flow
      }
    }
    return cmd;
  }

  public getLog(): readonly CommandLogEntry[] {
    return this.log;
  }
}
