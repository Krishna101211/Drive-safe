import type { AppConfig, Contact, Job } from '../core/types';

export const demoJob: Job = {
  customerName: 'Ramesh',
  customerPhone: '+919999900000', // fake number for the demo
  address: 'Shivajinagar, Pune',
};

/** Demo address book. The real app would use the Android contacts permission (finale). */
export const demoContacts: Contact[] = [
  { id: 'c1', names: ['ramesh kumar', 'रमेश कुमार'], phone: '+919999900001' },
  { id: 'c2', names: ['ramesh patil', 'रमेश पाटिल'], phone: '+919999900002' },
  { id: 'c3', names: ['priya sharma', 'प्रिया शर्मा'], phone: '+919999900003' },
];

export const APPS: AppConfig[] = [
  { id: 'swiggy', label: { en: 'Swiggy', hi: 'स्विगी' }, aliases: ['swiggy', 'स्विगी'], packageName: 'in.swiggy.android' },
  { id: 'zomato', label: { en: 'Zomato', hi: 'ज़ोमैटो' }, aliases: ['zomato', 'ज़ोमैटो', 'जोमैटो'], packageName: 'com.application.zomato' },
  { id: 'uber', label: { en: 'Uber', hi: 'उबर' }, aliases: ['uber', 'उबर'], packageName: 'com.ubercab' },
  { id: 'ola', label: { en: 'Ola', hi: 'ओला' }, aliases: ['ola', 'ओला'], packageName: 'com.olacabs.customer' },
  { id: 'rapido', label: { en: 'Rapido', hi: 'रैपिडो' }, aliases: ['rapido', 'रैपिडो', 'रेपिडो'], packageName: 'com.rapido.passenger' },
  { id: 'maps', label: { en: 'Google Maps', hi: 'गूगल मैप्स' }, aliases: ['google maps', 'maps', 'गूगल मैप', 'गूगल मैप्स', 'मैप्स', 'मैप'], packageName: 'com.google.android.apps.maps' },
];
