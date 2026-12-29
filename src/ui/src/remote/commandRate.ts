// How many commands the PC takes of one session: a burst, then so many a second (RemoteServer.CommandBurst, CommandsPerSecond).
// What goes beyond is dropped, over the socket without a word, and whoever asked waits for an answer that never comes. Photos and
// files ask twice for each file, so forty small ones are enough to get there. The transport counts along with the PC, everything
// that goes over the session, and holds back only what can wait (httpTransport.ts ask).
export const COMMAND_BURST = 40, COMMANDS_PER_SECOND = 20;
/** Left free by whoever can wait: for what the dashboard asks for itself and what a person taps meanwhile, and because commands
 * can reach the PC closer together than they were sent. */
export const FREE_COMMANDS = 12;

export interface CommandRate {
  /** A command goes out. */
  sent(): void;
  /** How long one that can wait has to, in ms; 0: it may go now. */
  wait(): number;
}
export function commandRate(now = () => performance.now()): CommandRate {
  let room = COMMAND_BURST, last = now();
  const fill = () => {
    const at = now();
    room = Math.min(COMMAND_BURST, room + Math.max(0, at - last) * COMMANDS_PER_SECOND / 1000);
    last = at;
  };
  return {
    sent() { fill(); room = Math.max(0, room - 1); },
    wait() { fill(); return room >= FREE_COMMANDS + 1 ? 0 : Math.ceil((FREE_COMMANDS + 1 - room) * 1000 / COMMANDS_PER_SECOND); },
  };
}
