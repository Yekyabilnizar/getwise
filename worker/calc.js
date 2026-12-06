/**
 * Rumus GetStock yang sama dengan di browser (src/getstock/*.js), untuk dipakai di Worker (mis. worker/cek.js).
 * File-file itu berbentuk UMD: di bundel Worker diperlakukan sebagai CommonJS sehingga `module.exports` berisi API-nya.
 */
import Ind from '../src/getstock/indicators.js';
import Pola from '../src/getstock/pola.js';
import Risk from '../src/getstock/risiko.js';
import Valuasi from '../src/getstock/valuasi-calc.js';
import Strat from '../src/getstock/strategi.js';
import Forecast from '../src/getstock/forecast.js';

export { Ind, Pola, Risk, Valuasi, Strat, Forecast };
