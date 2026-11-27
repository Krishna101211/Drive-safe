import { describe, expect, it } from 'vitest';
import { matchContacts, normalize, parse, stripWake } from './intentParser';
import { APPS, demoContacts } from '../data/demo';

const aliases = Object.fromEntries(APPS.map((a) => [a.id, a.aliases]));
const p = (s: string) => parse(s, aliases);

describe('normalize', () => {
  it('removes nukta, danda and punctuation', () => {
    expect(normalize('फ़ोन करो।')).toBe('फोन करो');
    expect(normalize('  Hello,  World!! ')).toBe('hello world');
  });
});

describe('navigate', () => {
  it.each([
    ['navigate to the customer', 'customer'],
    ['Navigate to customer location', 'customer'],
    ['कस्टमर तक नेविगेट करो', 'customer'],
    ['ग्राहक की लोकेशन पर ले चलो', 'customer'],
    ['customer ka raasta batao', 'customer'],
  ])('%s -> customer', (text, dest) => {
    expect(p(text)).toEqual({ type: 'navigate', dest });
  });
  it('extracts an English place', () => {
    expect(p('navigate to Shivajinagar Pune')).toEqual({ type: 'navigate', dest: 'shivajinagar pune' });
  });
  it('extracts a Hindi place', () => {
    expect(p('शिवाजीनगर तक नेविगेट करो')).toEqual({ type: 'navigate', dest: 'शिवाजीनगर' });
  });
  it('asks for a destination when missing', () => {
    expect(p('navigate')).toEqual({ type: 'navigate', dest: null });
    expect(p('नेविगेट करो')).toEqual({ type: 'navigate', dest: null });
  });
});

describe('call', () => {
  it.each(['call the customer', 'customer ko call karo', 'कस्टमर को कॉल करो', 'ग्राहक को फोन करो'])('%s', (t) => {
    expect(p(t)).toEqual({ type: 'call', who: 'customer' });
  });
  it('extracts a name', () => {
    expect(p('call Ramesh')).toEqual({ type: 'call', who: 'ramesh' });
    expect(p('रमेश को कॉल करो')).toEqual({ type: 'call', who: 'रमेश' });
  });
  it('asks whom when missing', () => {
    expect(p('call')).toEqual({ type: 'call', who: null });
  });
});

describe('open app', () => {
  it.each([
    ['open my delivery app', 'work'],
    ['मेरा डिलीवरी ऐप खोलो', 'work'],
    ['open swiggy', 'swiggy'],
    ['स्विगी खोलो', 'swiggy'],
    ['zomato kholo', 'zomato'],
    ['open maps', 'maps'],
  ])('%s -> %s', (text, app) => {
    expect(p(text)).toEqual({ type: 'openApp', app });
  });
});

describe('control commands', () => {
  it('end drive mode wins over cancel/stop', () => {
    for (const t of ['end drive mode', 'stop drive', 'ड्राइव खत्म करो', 'ड्राइव मोड बंद करो']) {
      expect(p(t)).toEqual({ type: 'end' });
    }
  });
  it('repeat', () => {
    for (const t of ['repeat', 'say again', 'फिर से बोलो', 'दोबारा बोलो', 'dobara bolo']) {
      expect(p(t)).toEqual({ type: 'repeat' });
    }
  });
  it('cancel', () => {
    for (const t of ['cancel', 'cancel navigation', 'रद्द करो', 'रुको']) {
      expect(p(t)).toEqual({ type: 'cancel' });
    }
  });
  it('unsupported / noise is unknown', () => {
    for (const t of ['', 'what is the weather', 'मौसम कैसा है', 'hmm']) {
      expect(p(t)).toEqual({ type: 'unknown' });
    }
  });
});

describe('wake phrase', () => {
  it('detects and strips', () => {
    expect(stripWake('Hey Drive Safe navigate to the customer')).toEqual({ woke: true, rest: 'navigate to the customer' });
    expect(stripWake('हे ड्राइव सेफ')).toEqual({ woke: true, rest: '' });
    expect(stripWake('navigate home').woke).toBe(false);
  });
});

describe('contact matching', () => {
  it('ambiguous first name returns both', () => {
    expect(matchContacts('ramesh', demoContacts).map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(matchContacts('रमेश', demoContacts).map((c) => c.id)).toEqual(['c1', 'c2']);
  });
  it('surname disambiguates', () => {
    expect(matchContacts('ramesh kumar', demoContacts).map((c) => c.id)).toEqual(['c1']);
    expect(matchContacts('patil', demoContacts).map((c) => c.id)).toEqual(['c2']);
  });
  it('no match', () => {
    expect(matchContacts('zzz', demoContacts)).toEqual([]);
    expect(matchContacts('', demoContacts)).toEqual([]);
  });
});
