/**
 * Form conditions can contain Yes/No or True/False labels in another language.
 * Recognize them regardless of the current UI language so switching languages
 * doesn't change which panels appear. Return undefined for unrecognized input
 * so an invalid condition can't accidentally match false.
 *
 * Workbench reads the same alias map when validating uploads and batch edits.
 * Keep old aliases when translations change so existing data still parses.
 */
import { escapeRegExp } from '../utils';
import booleanAliases from './booleanAliases.json';

const aliases = new Map<string, boolean>(Object.entries(booleanAliases));
const aliasPattern = Object.keys(booleanAliases).map(escapeRegExp).join('|');

export const booleanPattern = new RegExp(
  `^(?:${aliasPattern}|nan|null|undefined)$`,
  'iu'
);

export function parseBooleanString(value: string): boolean | undefined {
  return aliases.get(value.trim().toLowerCase());
}
