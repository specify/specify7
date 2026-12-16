import { xmlToSpec } from '../../Syncer/xmlUtils';
import { fieldFormattersSpec } from '../spec';

export function parseFormatter(source: string) {
  const xml = new DOMParser().parseFromString(source, 'text/xml');
  return xmlToSpec(xml.documentElement, fieldFormattersSpec())
    .fieldFormatters[0];
}
