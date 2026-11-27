/** Cities offered in setup. `en` is what we add to spoken places for Google Maps. */
export type City = { id: string; en: string; hi: string; aliases: string[] };

export const CITIES: City[] = [
  { id: 'pune', en: 'Pune', hi: 'पुणे', aliases: ['pune', 'पुणे', 'पूना', 'poona'] },
  { id: 'mumbai', en: 'Mumbai', hi: 'मुंबई', aliases: ['mumbai', 'मुंबई', 'मुम्बई', 'bombay', 'बॉम्बे'] },
  { id: 'bengaluru', en: 'Bengaluru', hi: 'बेंगलुरु', aliases: ['bengaluru', 'bangalore', 'बेंगलुरु', 'बैंगलोर', 'बंगलौर'] },
  { id: 'delhi', en: 'Delhi', hi: 'दिल्ली', aliases: ['delhi', 'दिल्ली', 'new delhi', 'नई दिल्ली'] },
  { id: 'hyderabad', en: 'Hyderabad', hi: 'हैदराबाद', aliases: ['hyderabad', 'हैदराबाद'] },
  { id: 'chennai', en: 'Chennai', hi: 'चेन्नई', aliases: ['chennai', 'चेन्नई', 'madras'] },
  { id: 'kolkata', en: 'Kolkata', hi: 'कोलकाता', aliases: ['kolkata', 'कोलकाता', 'calcutta'] },
  { id: 'nagpur', en: 'Nagpur', hi: 'नागपुर', aliases: ['nagpur', 'नागपुर'] },
  { id: 'nashik', en: 'Nashik', hi: 'नासिक', aliases: ['nashik', 'नासिक', 'नाशिक'] },
  { id: 'jaipur', en: 'Jaipur', hi: 'जयपुर', aliases: ['jaipur', 'जयपुर'] },
  { id: 'ahmedabad', en: 'Ahmedabad', hi: 'अहमदाबाद', aliases: ['ahmedabad', 'अहमदाबाद'] },
  { id: 'lucknow', en: 'Lucknow', hi: 'लखनऊ', aliases: ['lucknow', 'लखनऊ'] },
];

export const cityByEn = (en: string) => CITIES.find((c) => c.en === en);
