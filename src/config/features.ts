import type { Features } from '../core/commandExecutor';

/**
 * Which voice features are switched on. Features are turned on here, never by deleting code.
 * Telegram: DriveSafe opens the chat with the text typed in, the rider taps Send (SMS if Telegram is missing).
 */
export const features: Features = {
  call: true, // "call the customer" -> dialer with the number filled in (the rider taps Call)
  workApps: true, // "open my delivery app"
  telegram: true, // Telegram opens with the message typed in; the rider taps Send
};
