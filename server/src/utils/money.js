const Decimal = require('decimal.js');

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

function toDecimal(val) {
  if (val === null || val === undefined || val === '') return new Decimal(0);
  if (val instanceof Decimal) return val;
  if (typeof val === 'object' && typeof val.toString === 'function') {
    return new Decimal(val.toString());
  }
  return new Decimal(val);
}

function roundMoney(val) {
  return toDecimal(val).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

function toMoneyString(val) {
  return toDecimal(val).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

function addMoney(...values) {
  return values.reduce((acc, v) => acc.plus(toDecimal(v)), new Decimal(0)).toDecimalPlaces(2);
}

function subMoney(a, b) {
  return toDecimal(a).minus(toDecimal(b)).toDecimalPlaces(2);
}

function mulMoney(a, b) {
  return toDecimal(a).times(toDecimal(b)).toDecimalPlaces(2);
}

function divMoney(a, b) {
  return toDecimal(a).dividedBy(toDecimal(b)).toDecimalPlaces(2);
}

function percentOf(amount, pct) {
  return toDecimal(amount).times(toDecimal(pct)).dividedBy(100).toDecimalPlaces(2);
}

function convertCurrency(amount, exchangeRate) {
  return toDecimal(amount).times(toDecimal(exchangeRate)).toDecimalPlaces(2);
}

module.exports = {
  Decimal,
  toDecimal,
  roundMoney,
  toMoneyString,
  addMoney,
  subMoney,
  mulMoney,
  divMoney,
  percentOf,
  convertCurrency,
};
