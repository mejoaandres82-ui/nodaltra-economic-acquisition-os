var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/postgres-array/index.js
var require_postgres_array = __commonJS({
  "node_modules/postgres-array/index.js"(exports) {
    "use strict";
    exports.parse = function(source, transform) {
      return new ArrayParser(source, transform).parse();
    };
    var ArrayParser = class _ArrayParser {
      constructor(source, transform) {
        this.source = source;
        this.transform = transform || identity;
        this.position = 0;
        this.entries = [];
        this.recorded = [];
        this.dimension = 0;
      }
      isEof() {
        return this.position >= this.source.length;
      }
      nextCharacter() {
        var character = this.source[this.position++];
        if (character === "\\") {
          return {
            value: this.source[this.position++],
            escaped: true
          };
        }
        return {
          value: character,
          escaped: false
        };
      }
      record(character) {
        this.recorded.push(character);
      }
      newEntry(includeEmpty) {
        var entry;
        if (this.recorded.length > 0 || includeEmpty) {
          entry = this.recorded.join("");
          if (entry === "NULL" && !includeEmpty) {
            entry = null;
          }
          if (entry !== null) entry = this.transform(entry);
          this.entries.push(entry);
          this.recorded = [];
        }
      }
      consumeDimensions() {
        if (this.source[0] === "[") {
          while (!this.isEof()) {
            var char = this.nextCharacter();
            if (char.value === "=") break;
          }
        }
      }
      parse(nested) {
        var character, parser, quote;
        this.consumeDimensions();
        while (!this.isEof()) {
          character = this.nextCharacter();
          if (character.value === "{" && !quote) {
            this.dimension++;
            if (this.dimension > 1) {
              parser = new _ArrayParser(this.source.substr(this.position - 1), this.transform);
              this.entries.push(parser.parse(true));
              this.position += parser.position - 2;
            }
          } else if (character.value === "}" && !quote) {
            this.dimension--;
            if (!this.dimension) {
              this.newEntry();
              if (nested) return this.entries;
            }
          } else if (character.value === '"' && !character.escaped) {
            if (quote) this.newEntry(true);
            quote = !quote;
          } else if (character.value === "," && !quote) {
            this.newEntry();
          } else {
            this.record(character.value);
          }
        }
        if (this.dimension !== 0) {
          throw new Error("array dimension not balanced");
        }
        return this.entries;
      }
    };
    function identity(value) {
      return value;
    }
  }
});

// node_modules/pg-types/lib/arrayParser.js
var require_arrayParser = __commonJS({
  "node_modules/pg-types/lib/arrayParser.js"(exports, module) {
    var array = require_postgres_array();
    module.exports = {
      create: function(source, transform) {
        return {
          parse: function() {
            return array.parse(source, transform);
          }
        };
      }
    };
  }
});

// node_modules/postgres-date/index.js
var require_postgres_date = __commonJS({
  "node_modules/postgres-date/index.js"(exports, module) {
    "use strict";
    var DATE_TIME = /(\d{1,})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(\.\d{1,})?.*?( BC)?$/;
    var DATE = /^(\d{1,})-(\d{2})-(\d{2})( BC)?$/;
    var TIME_ZONE2 = /([Z+-])(\d{2})?:?(\d{2})?:?(\d{2})?/;
    var INFINITY = /^-?infinity$/;
    module.exports = function parseDate(isoDate3) {
      if (INFINITY.test(isoDate3)) {
        return Number(isoDate3.replace("i", "I"));
      }
      var matches = DATE_TIME.exec(isoDate3);
      if (!matches) {
        return getDate(isoDate3) || null;
      }
      var isBC = !!matches[8];
      var year = parseInt(matches[1], 10);
      if (isBC) {
        year = bcYearToNegativeYear(year);
      }
      var month = parseInt(matches[2], 10) - 1;
      var day = matches[3];
      var hour = parseInt(matches[4], 10);
      var minute = parseInt(matches[5], 10);
      var second = parseInt(matches[6], 10);
      var ms = matches[7];
      ms = ms ? 1e3 * parseFloat(ms) : 0;
      var date;
      var offset = timeZoneOffset(isoDate3);
      if (offset != null) {
        date = new Date(Date.UTC(year, month, day, hour, minute, second, ms));
        if (is0To99(year)) {
          date.setUTCFullYear(year);
        }
        if (offset !== 0) {
          date.setTime(date.getTime() - offset);
        }
      } else {
        date = new Date(year, month, day, hour, minute, second, ms);
        if (is0To99(year)) {
          date.setFullYear(year);
        }
      }
      return date;
    };
    function getDate(isoDate3) {
      var matches = DATE.exec(isoDate3);
      if (!matches) {
        return;
      }
      var year = parseInt(matches[1], 10);
      var isBC = !!matches[4];
      if (isBC) {
        year = bcYearToNegativeYear(year);
      }
      var month = parseInt(matches[2], 10) - 1;
      var day = matches[3];
      var date = new Date(year, month, day);
      if (is0To99(year)) {
        date.setFullYear(year);
      }
      return date;
    }
    function timeZoneOffset(isoDate3) {
      if (isoDate3.endsWith("+00")) {
        return 0;
      }
      var zone = TIME_ZONE2.exec(isoDate3.split(" ")[1]);
      if (!zone) return;
      var type = zone[1];
      if (type === "Z") {
        return 0;
      }
      var sign = type === "-" ? -1 : 1;
      var offset = parseInt(zone[2], 10) * 3600 + parseInt(zone[3] || 0, 10) * 60 + parseInt(zone[4] || 0, 10);
      return offset * sign * 1e3;
    }
    function bcYearToNegativeYear(year) {
      return -(year - 1);
    }
    function is0To99(num) {
      return num >= 0 && num < 100;
    }
  }
});

// node_modules/xtend/mutable.js
var require_mutable = __commonJS({
  "node_modules/xtend/mutable.js"(exports, module) {
    module.exports = extend;
    var hasOwnProperty = Object.prototype.hasOwnProperty;
    function extend(target) {
      for (var i = 1; i < arguments.length; i++) {
        var source = arguments[i];
        for (var key in source) {
          if (hasOwnProperty.call(source, key)) {
            target[key] = source[key];
          }
        }
      }
      return target;
    }
  }
});

// node_modules/postgres-interval/index.js
var require_postgres_interval = __commonJS({
  "node_modules/postgres-interval/index.js"(exports, module) {
    "use strict";
    var extend = require_mutable();
    module.exports = PostgresInterval;
    function PostgresInterval(raw) {
      if (!(this instanceof PostgresInterval)) {
        return new PostgresInterval(raw);
      }
      extend(this, parse(raw));
    }
    var properties = ["seconds", "minutes", "hours", "days", "months", "years"];
    PostgresInterval.prototype.toPostgres = function() {
      var filtered = properties.filter(this.hasOwnProperty, this);
      if (this.milliseconds && filtered.indexOf("seconds") < 0) {
        filtered.push("seconds");
      }
      if (filtered.length === 0) return "0";
      return filtered.map(function(property) {
        var value = this[property] || 0;
        if (property === "seconds" && this.milliseconds) {
          value = (value + this.milliseconds / 1e3).toFixed(6).replace(/\.?0+$/, "");
        }
        return value + " " + property;
      }, this).join(" ");
    };
    var propertiesISOEquivalent = {
      years: "Y",
      months: "M",
      days: "D",
      hours: "H",
      minutes: "M",
      seconds: "S"
    };
    var dateProperties = ["years", "months", "days"];
    var timeProperties = ["hours", "minutes", "seconds"];
    PostgresInterval.prototype.toISOString = PostgresInterval.prototype.toISO = function() {
      var datePart = dateProperties.map(buildProperty, this).join("");
      var timePart = timeProperties.map(buildProperty, this).join("");
      return "P" + datePart + "T" + timePart;
      function buildProperty(property) {
        var value = this[property] || 0;
        if (property === "seconds" && this.milliseconds) {
          value = (value + this.milliseconds / 1e3).toFixed(6).replace(/0+$/, "");
        }
        return value + propertiesISOEquivalent[property];
      }
    };
    var NUMBER = "([+-]?\\d+)";
    var YEAR = NUMBER + "\\s+years?";
    var MONTH = NUMBER + "\\s+mons?";
    var DAY = NUMBER + "\\s+days?";
    var TIME = "([+-])?([\\d]*):(\\d\\d):(\\d\\d)\\.?(\\d{1,6})?";
    var INTERVAL = new RegExp([YEAR, MONTH, DAY, TIME].map(function(regexString) {
      return "(" + regexString + ")?";
    }).join("\\s*"));
    var positions = {
      years: 2,
      months: 4,
      days: 6,
      hours: 9,
      minutes: 10,
      seconds: 11,
      milliseconds: 12
    };
    var negatives = ["hours", "minutes", "seconds", "milliseconds"];
    function parseMilliseconds(fraction) {
      var microseconds = fraction + "000000".slice(fraction.length);
      return parseInt(microseconds, 10) / 1e3;
    }
    function parse(interval) {
      if (!interval) return {};
      var matches = INTERVAL.exec(interval);
      var isNegative = matches[8] === "-";
      return Object.keys(positions).reduce(function(parsed, property) {
        var position = positions[property];
        var value = matches[position];
        if (!value) return parsed;
        value = property === "milliseconds" ? parseMilliseconds(value) : parseInt(value, 10);
        if (!value) return parsed;
        if (isNegative && ~negatives.indexOf(property)) {
          value *= -1;
        }
        parsed[property] = value;
        return parsed;
      }, {});
    }
  }
});

// node_modules/postgres-bytea/index.js
var require_postgres_bytea = __commonJS({
  "node_modules/postgres-bytea/index.js"(exports, module) {
    "use strict";
    var bufferFrom = Buffer.from || Buffer;
    module.exports = function parseBytea(input) {
      if (/^\\x/.test(input)) {
        return bufferFrom(input.substr(2), "hex");
      }
      var output = "";
      var i = 0;
      while (i < input.length) {
        if (input[i] !== "\\") {
          output += input[i];
          ++i;
        } else {
          if (/[0-7]{3}/.test(input.substr(i + 1, 3))) {
            output += String.fromCharCode(parseInt(input.substr(i + 1, 3), 8));
            i += 4;
          } else {
            var backslashes = 1;
            while (i + backslashes < input.length && input[i + backslashes] === "\\") {
              backslashes++;
            }
            for (var k = 0; k < Math.floor(backslashes / 2); ++k) {
              output += "\\";
            }
            i += Math.floor(backslashes / 2) * 2;
          }
        }
      }
      return bufferFrom(output, "binary");
    };
  }
});

// node_modules/pg-types/lib/textParsers.js
var require_textParsers = __commonJS({
  "node_modules/pg-types/lib/textParsers.js"(exports, module) {
    var array = require_postgres_array();
    var arrayParser = require_arrayParser();
    var parseDate = require_postgres_date();
    var parseInterval = require_postgres_interval();
    var parseByteA = require_postgres_bytea();
    function allowNull(fn) {
      return function nullAllowed(value) {
        if (value === null) return value;
        return fn(value);
      };
    }
    function parseBool(value) {
      if (value === null) return value;
      return value === "TRUE" || value === "t" || value === "true" || value === "y" || value === "yes" || value === "on" || value === "1";
    }
    function parseBoolArray(value) {
      if (!value) return null;
      return array.parse(value, parseBool);
    }
    function parseBaseTenInt(string) {
      return parseInt(string, 10);
    }
    function parseIntegerArray(value) {
      if (!value) return null;
      return array.parse(value, allowNull(parseBaseTenInt));
    }
    function parseBigIntegerArray(value) {
      if (!value) return null;
      return array.parse(value, allowNull(function(entry) {
        return parseBigInteger(entry).trim();
      }));
    }
    var parsePointArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parsePoint(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseFloatArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parseFloat(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseStringArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value);
      return p.parse();
    };
    var parseDateArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parseDate(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseIntervalArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parseInterval(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseByteAArray = function(value) {
      if (!value) {
        return null;
      }
      return array.parse(value, allowNull(parseByteA));
    };
    var parseInteger = function(value) {
      return parseInt(value, 10);
    };
    var parseBigInteger = function(value) {
      var valStr = String(value);
      if (/^\d+$/.test(valStr)) {
        return valStr;
      }
      return value;
    };
    var parseJsonArray = function(value) {
      if (!value) {
        return null;
      }
      return array.parse(value, allowNull(JSON.parse));
    };
    var parsePoint = function(value) {
      if (value[0] !== "(") {
        return null;
      }
      value = value.substring(1, value.length - 1).split(",");
      return {
        x: parseFloat(value[0]),
        y: parseFloat(value[1])
      };
    };
    var parseCircle = function(value) {
      if (value[0] !== "<" && value[1] !== "(") {
        return null;
      }
      var point = "(";
      var radius = "";
      var pointParsed = false;
      for (var i = 2; i < value.length - 1; i++) {
        if (!pointParsed) {
          point += value[i];
        }
        if (value[i] === ")") {
          pointParsed = true;
          continue;
        } else if (!pointParsed) {
          continue;
        }
        if (value[i] === ",") {
          continue;
        }
        radius += value[i];
      }
      var result = parsePoint(point);
      result.radius = parseFloat(radius);
      return result;
    };
    var init = function(register) {
      register(20, parseBigInteger);
      register(21, parseInteger);
      register(23, parseInteger);
      register(26, parseInteger);
      register(700, parseFloat);
      register(701, parseFloat);
      register(16, parseBool);
      register(1082, parseDate);
      register(1114, parseDate);
      register(1184, parseDate);
      register(600, parsePoint);
      register(651, parseStringArray);
      register(718, parseCircle);
      register(1e3, parseBoolArray);
      register(1001, parseByteAArray);
      register(1005, parseIntegerArray);
      register(1007, parseIntegerArray);
      register(1028, parseIntegerArray);
      register(1016, parseBigIntegerArray);
      register(1017, parsePointArray);
      register(1021, parseFloatArray);
      register(1022, parseFloatArray);
      register(1231, parseFloatArray);
      register(1014, parseStringArray);
      register(1015, parseStringArray);
      register(1008, parseStringArray);
      register(1009, parseStringArray);
      register(1040, parseStringArray);
      register(1041, parseStringArray);
      register(1115, parseDateArray);
      register(1182, parseDateArray);
      register(1185, parseDateArray);
      register(1186, parseInterval);
      register(1187, parseIntervalArray);
      register(17, parseByteA);
      register(114, JSON.parse.bind(JSON));
      register(3802, JSON.parse.bind(JSON));
      register(199, parseJsonArray);
      register(3807, parseJsonArray);
      register(3907, parseStringArray);
      register(2951, parseStringArray);
      register(791, parseStringArray);
      register(1183, parseStringArray);
      register(1270, parseStringArray);
    };
    module.exports = {
      init
    };
  }
});

// node_modules/pg-int8/index.js
var require_pg_int8 = __commonJS({
  "node_modules/pg-int8/index.js"(exports, module) {
    "use strict";
    var BASE = 1e6;
    function readInt8(buffer) {
      var high = buffer.readInt32BE(0);
      var low = buffer.readUInt32BE(4);
      var sign = "";
      if (high < 0) {
        high = ~high + (low === 0);
        low = ~low + 1 >>> 0;
        sign = "-";
      }
      var result = "";
      var carry;
      var t;
      var digits;
      var pad;
      var l;
      var i;
      {
        carry = high % BASE;
        high = high / BASE >>> 0;
        t = 4294967296 * carry + low;
        low = t / BASE >>> 0;
        digits = "" + (t - BASE * low);
        if (low === 0 && high === 0) {
          return sign + digits + result;
        }
        pad = "";
        l = 6 - digits.length;
        for (i = 0; i < l; i++) {
          pad += "0";
        }
        result = pad + digits + result;
      }
      {
        carry = high % BASE;
        high = high / BASE >>> 0;
        t = 4294967296 * carry + low;
        low = t / BASE >>> 0;
        digits = "" + (t - BASE * low);
        if (low === 0 && high === 0) {
          return sign + digits + result;
        }
        pad = "";
        l = 6 - digits.length;
        for (i = 0; i < l; i++) {
          pad += "0";
        }
        result = pad + digits + result;
      }
      {
        carry = high % BASE;
        high = high / BASE >>> 0;
        t = 4294967296 * carry + low;
        low = t / BASE >>> 0;
        digits = "" + (t - BASE * low);
        if (low === 0 && high === 0) {
          return sign + digits + result;
        }
        pad = "";
        l = 6 - digits.length;
        for (i = 0; i < l; i++) {
          pad += "0";
        }
        result = pad + digits + result;
      }
      {
        carry = high % BASE;
        t = 4294967296 * carry + low;
        digits = "" + t % BASE;
        return sign + digits + result;
      }
    }
    module.exports = readInt8;
  }
});

// node_modules/pg-types/lib/binaryParsers.js
var require_binaryParsers = __commonJS({
  "node_modules/pg-types/lib/binaryParsers.js"(exports, module) {
    var parseInt64 = require_pg_int8();
    var parseBits = function(data, bits, offset, invert, callback) {
      offset = offset || 0;
      invert = invert || false;
      callback = callback || function(lastValue, newValue, bits2) {
        return lastValue * Math.pow(2, bits2) + newValue;
      };
      var offsetBytes = offset >> 3;
      var inv = function(value) {
        if (invert) {
          return ~value & 255;
        }
        return value;
      };
      var mask = 255;
      var firstBits = 8 - offset % 8;
      if (bits < firstBits) {
        mask = 255 << 8 - bits & 255;
        firstBits = bits;
      }
      if (offset) {
        mask = mask >> offset % 8;
      }
      var result = 0;
      if (offset % 8 + bits >= 8) {
        result = callback(0, inv(data[offsetBytes]) & mask, firstBits);
      }
      var bytes = bits + offset >> 3;
      for (var i = offsetBytes + 1; i < bytes; i++) {
        result = callback(result, inv(data[i]), 8);
      }
      var lastBits = (bits + offset) % 8;
      if (lastBits > 0) {
        result = callback(result, inv(data[bytes]) >> 8 - lastBits, lastBits);
      }
      return result;
    };
    var parseFloatFromBits = function(data, precisionBits, exponentBits) {
      var bias = Math.pow(2, exponentBits - 1) - 1;
      var sign = parseBits(data, 1);
      var exponent = parseBits(data, exponentBits, 1);
      if (exponent === 0) {
        return 0;
      }
      var precisionBitsCounter = 1;
      var parsePrecisionBits = function(lastValue, newValue, bits) {
        if (lastValue === 0) {
          lastValue = 1;
        }
        for (var i = 1; i <= bits; i++) {
          precisionBitsCounter /= 2;
          if ((newValue & 1 << bits - i) > 0) {
            lastValue += precisionBitsCounter;
          }
        }
        return lastValue;
      };
      var mantissa = parseBits(data, precisionBits, exponentBits + 1, false, parsePrecisionBits);
      if (exponent == Math.pow(2, exponentBits + 1) - 1) {
        if (mantissa === 0) {
          return sign === 0 ? Infinity : -Infinity;
        }
        return NaN;
      }
      return (sign === 0 ? 1 : -1) * Math.pow(2, exponent - bias) * mantissa;
    };
    var parseInt16 = function(value) {
      if (parseBits(value, 1) == 1) {
        return -1 * (parseBits(value, 15, 1, true) + 1);
      }
      return parseBits(value, 15, 1);
    };
    var parseInt32 = function(value) {
      if (parseBits(value, 1) == 1) {
        return -1 * (parseBits(value, 31, 1, true) + 1);
      }
      return parseBits(value, 31, 1);
    };
    var parseFloat32 = function(value) {
      return parseFloatFromBits(value, 23, 8);
    };
    var parseFloat64 = function(value) {
      return parseFloatFromBits(value, 52, 11);
    };
    var parseNumeric = function(value) {
      var sign = parseBits(value, 16, 32);
      if (sign == 49152) {
        return NaN;
      }
      var weight = Math.pow(1e4, parseBits(value, 16, 16));
      var result = 0;
      var digits = [];
      var ndigits = parseBits(value, 16);
      for (var i = 0; i < ndigits; i++) {
        result += parseBits(value, 16, 64 + 16 * i) * weight;
        weight /= 1e4;
      }
      var scale = Math.pow(10, parseBits(value, 16, 48));
      return (sign === 0 ? 1 : -1) * Math.round(result * scale) / scale;
    };
    var parseDate = function(isUTC, value) {
      var sign = parseBits(value, 1);
      var rawValue = parseBits(value, 63, 1);
      var result = new Date((sign === 0 ? 1 : -1) * rawValue / 1e3 + 9466848e5);
      if (!isUTC) {
        result.setTime(result.getTime() + result.getTimezoneOffset() * 6e4);
      }
      result.usec = rawValue % 1e3;
      result.getMicroSeconds = function() {
        return this.usec;
      };
      result.setMicroSeconds = function(value2) {
        this.usec = value2;
      };
      result.getUTCMicroSeconds = function() {
        return this.usec;
      };
      return result;
    };
    var parseArray = function(value) {
      var dim = parseBits(value, 32);
      var flags = parseBits(value, 32, 32);
      var elementType = parseBits(value, 32, 64);
      var offset = 96;
      var dims = [];
      for (var i = 0; i < dim; i++) {
        dims[i] = parseBits(value, 32, offset);
        offset += 32;
        offset += 32;
      }
      var parseElement = function(elementType2) {
        var length = parseBits(value, 32, offset);
        offset += 32;
        if (length == 4294967295) {
          return null;
        }
        var result;
        if (elementType2 == 23 || elementType2 == 20) {
          result = parseBits(value, length * 8, offset);
          offset += length * 8;
          return result;
        } else if (elementType2 == 25) {
          result = value.toString(this.encoding, offset >> 3, (offset += length << 3) >> 3);
          return result;
        } else {
          console.log("ERROR: ElementType not implemented: " + elementType2);
        }
      };
      var parse = function(dimension, elementType2) {
        var array = [];
        var i2;
        if (dimension.length > 1) {
          var count = dimension.shift();
          for (i2 = 0; i2 < count; i2++) {
            array[i2] = parse(dimension, elementType2);
          }
          dimension.unshift(count);
        } else {
          for (i2 = 0; i2 < dimension[0]; i2++) {
            array[i2] = parseElement(elementType2);
          }
        }
        return array;
      };
      return parse(dims, elementType);
    };
    var parseText = function(value) {
      return value.toString("utf8");
    };
    var parseBool = function(value) {
      if (value === null) return null;
      return parseBits(value, 8) > 0;
    };
    var init = function(register) {
      register(20, parseInt64);
      register(21, parseInt16);
      register(23, parseInt32);
      register(26, parseInt32);
      register(1700, parseNumeric);
      register(700, parseFloat32);
      register(701, parseFloat64);
      register(16, parseBool);
      register(1114, parseDate.bind(null, false));
      register(1184, parseDate.bind(null, true));
      register(1e3, parseArray);
      register(1007, parseArray);
      register(1016, parseArray);
      register(1008, parseArray);
      register(1009, parseArray);
      register(25, parseText);
    };
    module.exports = {
      init
    };
  }
});

// node_modules/pg-types/lib/builtins.js
var require_builtins = __commonJS({
  "node_modules/pg-types/lib/builtins.js"(exports, module) {
    module.exports = {
      BOOL: 16,
      BYTEA: 17,
      CHAR: 18,
      INT8: 20,
      INT2: 21,
      INT4: 23,
      REGPROC: 24,
      TEXT: 25,
      OID: 26,
      TID: 27,
      XID: 28,
      CID: 29,
      JSON: 114,
      XML: 142,
      PG_NODE_TREE: 194,
      SMGR: 210,
      PATH: 602,
      POLYGON: 604,
      CIDR: 650,
      FLOAT4: 700,
      FLOAT8: 701,
      ABSTIME: 702,
      RELTIME: 703,
      TINTERVAL: 704,
      CIRCLE: 718,
      MACADDR8: 774,
      MONEY: 790,
      MACADDR: 829,
      INET: 869,
      ACLITEM: 1033,
      BPCHAR: 1042,
      VARCHAR: 1043,
      DATE: 1082,
      TIME: 1083,
      TIMESTAMP: 1114,
      TIMESTAMPTZ: 1184,
      INTERVAL: 1186,
      TIMETZ: 1266,
      BIT: 1560,
      VARBIT: 1562,
      NUMERIC: 1700,
      REFCURSOR: 1790,
      REGPROCEDURE: 2202,
      REGOPER: 2203,
      REGOPERATOR: 2204,
      REGCLASS: 2205,
      REGTYPE: 2206,
      UUID: 2950,
      TXID_SNAPSHOT: 2970,
      PG_LSN: 3220,
      PG_NDISTINCT: 3361,
      PG_DEPENDENCIES: 3402,
      TSVECTOR: 3614,
      TSQUERY: 3615,
      GTSVECTOR: 3642,
      REGCONFIG: 3734,
      REGDICTIONARY: 3769,
      JSONB: 3802,
      REGNAMESPACE: 4089,
      REGROLE: 4096
    };
  }
});

// node_modules/pg-types/index.js
var require_pg_types = __commonJS({
  "node_modules/pg-types/index.js"(exports) {
    var textParsers = require_textParsers();
    var binaryParsers = require_binaryParsers();
    var arrayParser = require_arrayParser();
    var builtinTypes = require_builtins();
    exports.getTypeParser = getTypeParser;
    exports.setTypeParser = setTypeParser;
    exports.arrayParser = arrayParser;
    exports.builtins = builtinTypes;
    var typeParsers = {
      text: {},
      binary: {}
    };
    function noParse(val) {
      return String(val);
    }
    function getTypeParser(oid, format) {
      format = format || "text";
      if (!typeParsers[format]) {
        return noParse;
      }
      return typeParsers[format][oid] || noParse;
    }
    function setTypeParser(oid, format, parseFn) {
      if (typeof format == "function") {
        parseFn = format;
        format = "text";
      }
      typeParsers[format][oid] = parseFn;
    }
    textParsers.init(function(oid, converter) {
      typeParsers.text[oid] = converter;
    });
    binaryParsers.init(function(oid, converter) {
      typeParsers.binary[oid] = converter;
    });
  }
});

// node_modules/pg/lib/defaults.js
var require_defaults = __commonJS({
  "node_modules/pg/lib/defaults.js"(exports, module) {
    "use strict";
    var user;
    try {
      user = process.platform === "win32" ? process.env.USERNAME : process.env.USER;
    } catch {
    }
    module.exports = {
      // database host. defaults to localhost
      host: "localhost",
      // database user's name
      user,
      // name of database to connect
      database: void 0,
      // database user's password
      password: null,
      // a Postgres connection string to be used instead of setting individual connection items
      // NOTE:  Setting this value will cause it to override any other value (such as database or user) defined
      // in the defaults object.
      connectionString: void 0,
      // database port
      port: 5432,
      // number of rows to return at a time from a prepared statement's
      // portal. 0 will return all rows at once
      rows: 0,
      // binary result mode
      binary: false,
      // Connection pool options - see https://github.com/brianc/node-pg-pool
      // number of connections to use in connection pool
      // 0 will disable connection pooling
      max: 10,
      // max milliseconds a client can go unused before it is removed
      // from the pool and destroyed
      idleTimeoutMillis: 3e4,
      client_encoding: "",
      ssl: false,
      // SSL negotiation style: 'postgres' (traditional SSLRequest) or 'direct'
      sslnegotiation: void 0,
      application_name: void 0,
      fallback_application_name: void 0,
      options: void 0,
      parseInputDatesAsUTC: false,
      // max milliseconds any query using this connection will execute for before timing out in error.
      // false=unlimited
      statement_timeout: false,
      // Abort any statement that waits longer than the specified duration in milliseconds while attempting to acquire a lock.
      // false=unlimited
      lock_timeout: false,
      // Terminate any session with an open transaction that has been idle for longer than the specified duration in milliseconds
      // false=unlimited
      idle_in_transaction_session_timeout: false,
      // max milliseconds to wait for query to complete (client side)
      query_timeout: false,
      connect_timeout: 0,
      keepalives: 1,
      keepalives_idle: 0
    };
    var pgTypes = require_pg_types();
    var parseBigInteger = pgTypes.getTypeParser(20, "text");
    var parseBigIntegerArray = pgTypes.getTypeParser(1016, "text");
    module.exports.__defineSetter__("parseInt8", function(val) {
      pgTypes.setTypeParser(20, "text", val ? pgTypes.getTypeParser(23, "text") : parseBigInteger);
      pgTypes.setTypeParser(1016, "text", val ? pgTypes.getTypeParser(1007, "text") : parseBigIntegerArray);
    });
  }
});

// node_modules/pg/lib/utils.js
var require_utils = __commonJS({
  "node_modules/pg/lib/utils.js"(exports, module) {
    "use strict";
    var defaults2 = require_defaults();
    var nodeUtils = __require("util");
    var { isDate } = __require("util/types");
    var invalidDateDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Sending an invalid date to Postgres is deprecated and will throw an error in the next major version of pg. Ensure any Date object passed as a query parameter is valid.",
      "PG_INVALID_DATE"
    );
    function escapeElement(elementRepresentation) {
      const escaped = elementRepresentation.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      return '"' + escaped + '"';
    }
    function arrayString(val) {
      let result = "{";
      for (let i = 0; i < val.length; i++) {
        if (i > 0) {
          result += ",";
        }
        let item = val[i];
        if (item == null) {
          result += "NULL";
        } else if (Array.isArray(item)) {
          result += arrayString(item);
        } else if (ArrayBuffer.isView(item)) {
          if (!(item instanceof Buffer)) {
            item = Buffer.from(item.buffer, item.byteOffset, item.byteLength);
          }
          result += "\\\\x" + item.toString("hex");
        } else {
          result += escapeElement(prepareValue(item));
        }
      }
      result += "}";
      return result;
    }
    var prepareValue = function(val, seen) {
      if (val == null) {
        return null;
      }
      if (typeof val === "object") {
        if (val instanceof Buffer) {
          return val;
        }
        if (ArrayBuffer.isView(val)) {
          return Buffer.from(val.buffer, val.byteOffset, val.byteLength);
        }
        if (isDate(val)) {
          if (isNaN(val.getTime())) {
            invalidDateDeprecationNotice();
          }
          if (defaults2.parseInputDatesAsUTC) {
            return dateToStringUTC(val);
          } else {
            return dateToString(val);
          }
        }
        if (Array.isArray(val)) {
          return arrayString(val);
        }
        return prepareObject(val, seen);
      }
      return val.toString();
    };
    function prepareObject(val, seen) {
      if (val && typeof val.toPostgres === "function") {
        seen = seen || [];
        if (seen.indexOf(val) !== -1) {
          throw new Error('circular reference detected while preparing "' + val + '" for query');
        }
        seen.push(val);
        return prepareValue(val.toPostgres(prepareValue), seen);
      }
      return JSON.stringify(val);
    }
    function dateToString(date) {
      let offset = -date.getTimezoneOffset();
      let year = date.getFullYear();
      const isBCYear = year < 1;
      if (isBCYear) year = Math.abs(year) + 1;
      let ret = String(year).padStart(4, "0") + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0") + "T" + String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0") + ":" + String(date.getSeconds()).padStart(2, "0") + "." + String(date.getMilliseconds()).padStart(3, "0");
      if (offset < 0) {
        ret += "-";
        offset *= -1;
      } else {
        ret += "+";
      }
      ret += String(Math.floor(offset / 60)).padStart(2, "0") + ":" + String(offset % 60).padStart(2, "0");
      if (isBCYear) ret += " BC";
      return ret;
    }
    function dateToStringUTC(date) {
      let year = date.getUTCFullYear();
      const isBCYear = year < 1;
      if (isBCYear) year = Math.abs(year) + 1;
      let ret = String(year).padStart(4, "0") + "-" + String(date.getUTCMonth() + 1).padStart(2, "0") + "-" + String(date.getUTCDate()).padStart(2, "0") + "T" + String(date.getUTCHours()).padStart(2, "0") + ":" + String(date.getUTCMinutes()).padStart(2, "0") + ":" + String(date.getUTCSeconds()).padStart(2, "0") + "." + String(date.getUTCMilliseconds()).padStart(3, "0");
      ret += "+00:00";
      if (isBCYear) ret += " BC";
      return ret;
    }
    function normalizeQueryConfig(config2, values, callback) {
      config2 = typeof config2 === "string" ? { text: config2 } : cloneQueryConfig(config2);
      if (values) {
        if (typeof values === "function") {
          config2.callback = values;
        } else {
          config2.values = values;
        }
      }
      if (callback) {
        config2.callback = callback;
      }
      return config2;
    }
    function cloneQueryConfig(config2) {
      if (config2 == null) {
        return config2;
      }
      return Object.defineProperties(Object.create(Object.getPrototypeOf(config2)), Object.getOwnPropertyDescriptors(config2));
    }
    var escapeIdentifier2 = function(str) {
      return '"' + str.replace(/"/g, '""') + '"';
    };
    var escapeLiteral2 = function(str) {
      let hasBackslash = false;
      let escaped = "'";
      if (str == null) {
        return "''";
      }
      if (typeof str !== "string") {
        return "''";
      }
      for (let i = 0; i < str.length; i++) {
        const c = str[i];
        if (c === "'") {
          escaped += c + c;
        } else if (c === "\\") {
          escaped += c + c;
          hasBackslash = true;
        } else {
          escaped += c;
        }
      }
      escaped += "'";
      if (hasBackslash === true) {
        escaped = " E" + escaped;
      }
      return escaped;
    };
    module.exports = {
      prepareValue: function prepareValueWrapper(value) {
        return prepareValue(value);
      },
      normalizeQueryConfig,
      escapeIdentifier: escapeIdentifier2,
      escapeLiteral: escapeLiteral2
    };
  }
});

// node_modules/pg/lib/crypto/utils.js
var require_utils2 = __commonJS({
  "node_modules/pg/lib/crypto/utils.js"(exports, module) {
    var nodeCrypto = __require("crypto");
    module.exports = {
      postgresMd5PasswordHash,
      randomBytes: randomBytes2,
      deriveKey,
      sha256,
      hashByName,
      hmacSha256,
      md5
    };
    var webCrypto = nodeCrypto.webcrypto || globalThis.crypto;
    var subtleCrypto = webCrypto.subtle;
    var textEncoder = new TextEncoder();
    function randomBytes2(length) {
      return webCrypto.getRandomValues(Buffer.alloc(length));
    }
    async function md5(string) {
      try {
        return nodeCrypto.createHash("md5").update(string, "utf-8").digest("hex");
      } catch (e) {
        const data = typeof string === "string" ? textEncoder.encode(string) : string;
        const hash = await subtleCrypto.digest("MD5", data);
        return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
      }
    }
    async function postgresMd5PasswordHash(user, password, salt) {
      const inner = await md5(password + user);
      const outer = await md5(Buffer.concat([Buffer.from(inner), salt]));
      return "md5" + outer;
    }
    async function sha256(text) {
      return await subtleCrypto.digest("SHA-256", text);
    }
    async function hashByName(hashName, text) {
      return await subtleCrypto.digest(hashName, text);
    }
    async function hmacSha256(keyBuffer, msg) {
      const key = await subtleCrypto.importKey("raw", keyBuffer, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      return await subtleCrypto.sign("HMAC", key, textEncoder.encode(msg));
    }
    async function deriveKey(password, salt, iterations) {
      const key = await subtleCrypto.importKey("raw", textEncoder.encode(password), "PBKDF2", false, ["deriveBits"]);
      const params = { name: "PBKDF2", hash: "SHA-256", salt, iterations };
      return await subtleCrypto.deriveBits(params, key, 32 * 8, ["deriveBits"]);
    }
  }
});

// node_modules/pg/lib/crypto/cert-signatures.js
var require_cert_signatures = __commonJS({
  "node_modules/pg/lib/crypto/cert-signatures.js"(exports, module) {
    function x509Error(msg, cert) {
      return new Error("SASL channel binding: " + msg + " when parsing public certificate " + cert.toString("base64"));
    }
    function readASN1Length(data, index) {
      let length = data[index++];
      if (length < 128) return { length, index };
      const lengthBytes = length & 127;
      if (lengthBytes > 4) throw x509Error("bad length", data);
      length = 0;
      for (let i = 0; i < lengthBytes; i++) {
        length = length << 8 | data[index++];
      }
      return { length, index };
    }
    function readASN1OID(data, index) {
      if (data[index++] !== 6) throw x509Error("non-OID data", data);
      const { length: OIDLength, index: indexAfterOIDLength } = readASN1Length(data, index);
      index = indexAfterOIDLength;
      const lastIndex = index + OIDLength;
      const byte1 = data[index++];
      let oid = (byte1 / 40 >> 0) + "." + byte1 % 40;
      while (index < lastIndex) {
        let value = 0;
        while (index < lastIndex) {
          const nextByte = data[index++];
          value = value << 7 | nextByte & 127;
          if (nextByte < 128) break;
        }
        oid += "." + value;
      }
      return { oid, index };
    }
    function expectASN1Seq(data, index) {
      if (data[index++] !== 48) throw x509Error("non-sequence data", data);
      return readASN1Length(data, index);
    }
    function signatureAlgorithmHashFromCertificate(data, index) {
      if (index === void 0) index = 0;
      index = expectASN1Seq(data, index).index;
      const { length: certInfoLength, index: indexAfterCertInfoLength } = expectASN1Seq(data, index);
      index = indexAfterCertInfoLength + certInfoLength;
      index = expectASN1Seq(data, index).index;
      const { oid, index: indexAfterOID } = readASN1OID(data, index);
      switch (oid) {
        // RSA
        case "1.2.840.113549.1.1.4":
          return "MD5";
        case "1.2.840.113549.1.1.5":
          return "SHA-1";
        case "1.2.840.113549.1.1.11":
          return "SHA-256";
        case "1.2.840.113549.1.1.12":
          return "SHA-384";
        case "1.2.840.113549.1.1.13":
          return "SHA-512";
        case "1.2.840.113549.1.1.14":
          return "SHA-224";
        case "1.2.840.113549.1.1.15":
          return "SHA512-224";
        case "1.2.840.113549.1.1.16":
          return "SHA512-256";
        // ECDSA
        case "1.2.840.10045.4.1":
          return "SHA-1";
        case "1.2.840.10045.4.3.1":
          return "SHA-224";
        case "1.2.840.10045.4.3.2":
          return "SHA-256";
        case "1.2.840.10045.4.3.3":
          return "SHA-384";
        case "1.2.840.10045.4.3.4":
          return "SHA-512";
        // RSASSA-PSS: hash is indicated separately
        case "1.2.840.113549.1.1.10": {
          index = indexAfterOID;
          index = expectASN1Seq(data, index).index;
          if (data[index++] !== 160) throw x509Error("non-tag data", data);
          index = readASN1Length(data, index).index;
          index = expectASN1Seq(data, index).index;
          const { oid: hashOID } = readASN1OID(data, index);
          switch (hashOID) {
            // standalone hash OIDs
            case "1.2.840.113549.2.5":
              return "MD5";
            case "1.3.14.3.2.26":
              return "SHA-1";
            case "2.16.840.1.101.3.4.2.1":
              return "SHA-256";
            case "2.16.840.1.101.3.4.2.2":
              return "SHA-384";
            case "2.16.840.1.101.3.4.2.3":
              return "SHA-512";
          }
          throw x509Error("unknown hash OID " + hashOID, data);
        }
        // Ed25519 -- see https://github.com/openssl/openssl/issues/15477
        case "1.3.101.110":
        case "1.3.101.112":
          return "SHA-512";
        // Ed448 -- still not in pg 17.2 (if supported, digest would be SHAKE256 x 64 bytes)
        case "1.3.101.111":
        case "1.3.101.113":
          throw x509Error("Ed448 certificate channel binding is not currently supported by Postgres");
      }
      throw x509Error("unknown OID " + oid, data);
    }
    module.exports = { signatureAlgorithmHashFromCertificate };
  }
});

// node_modules/pg/lib/crypto/sasl.js
var require_sasl = __commonJS({
  "node_modules/pg/lib/crypto/sasl.js"(exports, module) {
    "use strict";
    var crypto3 = require_utils2();
    var { signatureAlgorithmHashFromCertificate } = require_cert_signatures();
    function saslprep(password) {
      const nonAsciiSpace = /[\u00A0\u1680\u2000-\u200B\u202F\u205F\u3000]/g;
      const mappedToNothing = /[\u00AD\u034F\u1806\u180B\u180C\u180D\u200C\u200D\u2060\uFE00-\uFE0F\uFEFF]/g;
      return password.replace(nonAsciiSpace, " ").replace(mappedToNothing, "").normalize("NFKC");
    }
    var DEFAULT_MAX_SCRAM_ITERATIONS = 1e5;
    function startSession(mechanisms, stream, scramMaxIterations = DEFAULT_MAX_SCRAM_ITERATIONS) {
      const candidates = ["SCRAM-SHA-256"];
      if (stream) candidates.unshift("SCRAM-SHA-256-PLUS");
      const mechanism = candidates.find((candidate) => mechanisms.includes(candidate));
      if (!mechanism) {
        throw new Error("SASL: Only mechanism(s) " + candidates.join(" and ") + " are supported");
      }
      if (mechanism === "SCRAM-SHA-256-PLUS" && typeof stream.getPeerCertificate !== "function") {
        throw new Error("SASL: Mechanism SCRAM-SHA-256-PLUS requires a certificate");
      }
      const clientNonce = crypto3.randomBytes(18).toString("base64");
      const gs2Header = mechanism === "SCRAM-SHA-256-PLUS" ? "p=tls-server-end-point" : stream ? "y" : "n";
      return {
        mechanism,
        clientNonce,
        response: gs2Header + ",,n=*,r=" + clientNonce,
        message: "SASLInitialResponse",
        scramMaxIterations
      };
    }
    async function continueSession(session, password, serverData, stream) {
      if (session.message !== "SASLInitialResponse") {
        throw new Error("SASL: Last message was not SASLInitialResponse");
      }
      if (typeof password !== "string") {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string");
      }
      if (password === "") {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a non-empty string");
      }
      if (typeof serverData !== "string") {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: serverData must be a string");
      }
      const sv = parseServerFirstMessage(serverData);
      if (!sv.nonce.startsWith(session.clientNonce)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: server nonce does not start with client nonce");
      } else if (sv.nonce.length === session.clientNonce.length) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: server nonce is too short");
      }
      const scramMaxIterations = typeof session.scramMaxIterations === "number" ? session.scramMaxIterations : DEFAULT_MAX_SCRAM_ITERATIONS;
      if (scramMaxIterations !== 0 && sv.iteration > scramMaxIterations) {
        throw new Error(
          "SASL: SCRAM-SERVER-FIRST-MESSAGE: iteration count " + sv.iteration + " exceeds scramMaxIterations of " + scramMaxIterations
        );
      }
      const clientFirstMessageBare = "n=*,r=" + session.clientNonce;
      const serverFirstMessage = "r=" + sv.nonce + ",s=" + sv.salt + ",i=" + sv.iteration;
      let channelBinding = stream ? "eSws" : "biws";
      if (session.mechanism === "SCRAM-SHA-256-PLUS") {
        const peerCert = stream.getPeerCertificate().raw;
        let hashName = signatureAlgorithmHashFromCertificate(peerCert);
        if (hashName === "MD5" || hashName === "SHA-1") hashName = "SHA-256";
        const certHash = await crypto3.hashByName(hashName, peerCert);
        const bindingData = Buffer.concat([Buffer.from("p=tls-server-end-point,,"), Buffer.from(certHash)]);
        channelBinding = bindingData.toString("base64");
      }
      const clientFinalMessageWithoutProof = "c=" + channelBinding + ",r=" + sv.nonce;
      const authMessage = clientFirstMessageBare + "," + serverFirstMessage + "," + clientFinalMessageWithoutProof;
      const saltBytes = Buffer.from(sv.salt, "base64");
      const saltedPassword = await crypto3.deriveKey(saslprep(password), saltBytes, sv.iteration);
      const clientKey = await crypto3.hmacSha256(saltedPassword, "Client Key");
      const storedKey = await crypto3.sha256(clientKey);
      const clientSignature = await crypto3.hmacSha256(storedKey, authMessage);
      const clientProof = xorBuffers(Buffer.from(clientKey), Buffer.from(clientSignature)).toString("base64");
      const serverKey = await crypto3.hmacSha256(saltedPassword, "Server Key");
      const serverSignatureBytes = await crypto3.hmacSha256(serverKey, authMessage);
      session.message = "SASLResponse";
      session.serverSignature = Buffer.from(serverSignatureBytes).toString("base64");
      session.response = clientFinalMessageWithoutProof + ",p=" + clientProof;
    }
    function finalizeSession(session, serverData) {
      if (session.message !== "SASLResponse") {
        throw new Error("SASL: Last message was not SASLResponse");
      }
      if (typeof serverData !== "string") {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: serverData must be a string");
      }
      const { serverSignature } = parseServerFinalMessage(serverData);
      if (serverSignature !== session.serverSignature) {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: server signature does not match");
      }
    }
    function isPrintableChars(text) {
      if (typeof text !== "string") {
        throw new TypeError("SASL: text must be a string");
      }
      return text.split("").map((_, i) => text.charCodeAt(i)).every((c) => c >= 33 && c <= 43 || c >= 45 && c <= 126);
    }
    function isBase64(text) {
      return /^(?:[a-zA-Z0-9+/]{4})*(?:[a-zA-Z0-9+/]{2}==|[a-zA-Z0-9+/]{3}=)?$/.test(text);
    }
    function parseAttributePairs(text) {
      if (typeof text !== "string") {
        throw new TypeError("SASL: attribute pairs text must be a string");
      }
      return new Map(
        text.split(",").map((attrValue) => {
          if (!/^.=/.test(attrValue)) {
            throw new Error("SASL: Invalid attribute pair entry");
          }
          const name = attrValue[0];
          const value = attrValue.substring(2);
          return [name, value];
        })
      );
    }
    function parseServerFirstMessage(data) {
      const attrPairs = parseAttributePairs(data);
      const nonce = attrPairs.get("r");
      if (!nonce) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: nonce missing");
      } else if (!isPrintableChars(nonce)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: nonce must only contain printable characters");
      }
      const salt = attrPairs.get("s");
      if (!salt) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: salt missing");
      } else if (!isBase64(salt)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: salt must be base64");
      }
      const iterationText = attrPairs.get("i");
      if (!iterationText) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: iteration missing");
      } else if (!/^[1-9][0-9]*$/.test(iterationText)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: invalid iteration count");
      }
      const iteration = parseInt(iterationText, 10);
      return {
        nonce,
        salt,
        iteration
      };
    }
    function parseServerFinalMessage(serverData) {
      const attrPairs = parseAttributePairs(serverData);
      const error = attrPairs.get("e");
      const serverSignature = attrPairs.get("v");
      if (error) {
        throw new Error(`SASL: SCRAM-SERVER-FINAL-MESSAGE: server returned error: "${error}"`);
      }
      if (!serverSignature) {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: server signature is missing");
      } else if (!isBase64(serverSignature)) {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: server signature must be base64");
      }
      return {
        serverSignature
      };
    }
    function xorBuffers(a, b) {
      if (!Buffer.isBuffer(a)) {
        throw new TypeError("first argument must be a Buffer");
      }
      if (!Buffer.isBuffer(b)) {
        throw new TypeError("second argument must be a Buffer");
      }
      if (a.length !== b.length) {
        throw new Error("Buffer lengths must match");
      }
      if (a.length === 0) {
        throw new Error("Buffers cannot be empty");
      }
      return Buffer.from(a.map((_, i) => a[i] ^ b[i]));
    }
    module.exports = {
      startSession,
      continueSession,
      finalizeSession,
      DEFAULT_MAX_SCRAM_ITERATIONS
    };
  }
});

// node_modules/pg/lib/type-overrides.js
var require_type_overrides = __commonJS({
  "node_modules/pg/lib/type-overrides.js"(exports, module) {
    "use strict";
    var types2 = require_pg_types();
    function TypeOverrides2(userTypes) {
      this._types = userTypes || types2;
      this.text = {};
      this.binary = {};
    }
    TypeOverrides2.prototype.getOverrides = function(format) {
      switch (format) {
        case "text":
          return this.text;
        case "binary":
          return this.binary;
        default:
          return {};
      }
    };
    TypeOverrides2.prototype.setTypeParser = function(oid, format, parseFn) {
      if (typeof format === "function") {
        parseFn = format;
        format = "text";
      }
      this.getOverrides(format)[oid] = parseFn;
    };
    TypeOverrides2.prototype.getTypeParser = function(oid, format) {
      format = format || "text";
      return this.getOverrides(format)[oid] || this._types.getTypeParser(oid, format);
    };
    module.exports = TypeOverrides2;
  }
});

// node_modules/pg-connection-string/index.js
var require_pg_connection_string = __commonJS({
  "node_modules/pg-connection-string/index.js"(exports, module) {
    "use strict";
    function parse(str, options = {}) {
      if (str.charAt(0) === "/") {
        const config3 = str.split(" ");
        return { host: config3[0], database: config3[1] };
      }
      const config2 = /* @__PURE__ */ Object.create(null);
      let result;
      let dummyHost = false;
      if (/ |%[^a-f0-9]|%[a-f0-9][^a-f0-9]/i.test(str)) {
        str = encodeURI(str).replace(/%25(\d\d)/g, "%$1");
      }
      try {
        try {
          result = new URL(str, "postgres://base");
        } catch (e) {
          result = new URL(str.replace("@/", "@___DUMMY___/"), "postgres://base");
          dummyHost = true;
        }
      } catch (err) {
        err.input && (err.input = "*****REDACTED*****");
        throw err;
      }
      for (const entry of result.searchParams.entries()) {
        config2[entry[0]] = entry[1];
      }
      config2.user = config2.user || decodeURIComponent(result.username);
      config2.password = config2.password || decodeURIComponent(result.password);
      if (result.protocol == "socket:") {
        config2.host = decodeURI(result.pathname);
        config2.database = result.searchParams.get("db");
        config2.client_encoding = result.searchParams.get("encoding");
        return config2;
      }
      const hostname = (dummyHost ? "" : result.hostname).replace(/^\[(.+)\]$/, "$1");
      if (!config2.host) {
        config2.host = decodeURIComponent(hostname);
      } else if (hostname && /^%2f/i.test(hostname)) {
        result.pathname = hostname + result.pathname;
      }
      if (!config2.port) {
        config2.port = result.port;
      }
      const pathname = result.pathname.slice(1) || null;
      config2.database = pathname ? decodeURI(pathname) : null;
      if (config2.ssl === "true" || config2.ssl === "1") {
        config2.ssl = true;
      }
      if (config2.ssl === "0") {
        config2.ssl = false;
      }
      if (config2.sslcert || config2.sslkey || config2.sslrootcert || config2.sslmode) {
        config2.ssl = {};
      }
      if (config2.sslnegotiation === "direct" && config2.ssl === void 0) {
        config2.ssl = true;
      }
      const fs = config2.sslcert || config2.sslkey || config2.sslrootcert ? __require("fs") : null;
      if (config2.sslcert) {
        config2.ssl.cert = fs.readFileSync(config2.sslcert).toString();
      }
      if (config2.sslkey) {
        config2.ssl.key = fs.readFileSync(config2.sslkey).toString();
      }
      if (config2.sslrootcert) {
        config2.ssl.ca = fs.readFileSync(config2.sslrootcert).toString();
      }
      if (options.useLibpqCompat && config2.uselibpqcompat) {
        throw new Error("Both useLibpqCompat and uselibpqcompat are set. Please use only one of them.");
      }
      if (config2.uselibpqcompat === "true" || options.useLibpqCompat) {
        switch (config2.sslmode) {
          case "disable": {
            config2.ssl = false;
            break;
          }
          case "prefer": {
            config2.ssl.rejectUnauthorized = false;
            break;
          }
          case "require": {
            if (config2.sslrootcert) {
              config2.ssl.checkServerIdentity = function() {
              };
            } else {
              config2.ssl.rejectUnauthorized = false;
            }
            break;
          }
          case "verify-ca": {
            if (!config2.ssl.ca) {
              throw new Error(
                "SECURITY WARNING: Using sslmode=verify-ca requires specifying a CA with sslrootcert. If a public CA is used, verify-ca allows connections to a server that somebody else may have registered with the CA, making you vulnerable to Man-in-the-Middle attacks. Either specify a custom CA certificate with sslrootcert parameter or use sslmode=verify-full for proper security."
              );
            }
            config2.ssl.checkServerIdentity = function() {
            };
            break;
          }
          case "verify-full": {
            break;
          }
        }
      } else {
        switch (config2.sslmode) {
          case "disable": {
            config2.ssl = false;
            break;
          }
          case "prefer":
          case "require":
          case "verify-ca":
          case "verify-full": {
            if (config2.sslmode !== "verify-full") {
              deprecatedSslModeWarning(config2.sslmode);
            }
            break;
          }
          case "no-verify": {
            config2.ssl.rejectUnauthorized = false;
            break;
          }
        }
      }
      return config2;
    }
    function toConnectionOptions(sslConfig) {
      const connectionOptions = Object.entries(sslConfig).reduce((c, [key, value]) => {
        if (value !== void 0 && value !== null) {
          c[key] = value;
        }
        return c;
      }, /* @__PURE__ */ Object.create(null));
      return connectionOptions;
    }
    function toClientConfig(config2) {
      const poolConfig = Object.entries(config2).reduce((c, [key, value]) => {
        if (key === "ssl") {
          const sslConfig = value;
          if (typeof sslConfig === "boolean") {
            c[key] = sslConfig;
          }
          if (typeof sslConfig === "object") {
            c[key] = toConnectionOptions(sslConfig);
          }
        } else if (value !== void 0 && value !== null) {
          if (key === "port") {
            if (value !== "") {
              const v = parseInt(value, 10);
              if (isNaN(v)) {
                throw new Error(`Invalid ${key}: ${value}`);
              }
              c[key] = v;
            }
          } else {
            c[key] = value;
          }
        }
        return c;
      }, /* @__PURE__ */ Object.create(null));
      return poolConfig;
    }
    function parseIntoClientConfig(str) {
      return toClientConfig(parse(str));
    }
    function deprecatedSslModeWarning(sslmode) {
      if (!deprecatedSslModeWarning.warned && typeof process !== "undefined" && process.emitWarning) {
        deprecatedSslModeWarning.warned = true;
        process.emitWarning(`SECURITY WARNING: The SSL modes 'prefer', 'require', and 'verify-ca' are treated as aliases for 'verify-full'.
In the next major version (pg-connection-string v3.0.0 and pg v9.0.0), these modes will adopt standard libpq semantics, which have weaker security guarantees.

To prepare for this change:
- If you want the current behavior, explicitly use 'sslmode=verify-full'
- If you want libpq compatibility now, use 'uselibpqcompat=true&sslmode=${sslmode}'

See https://www.postgresql.org/docs/current/libpq-ssl.html for libpq SSL mode definitions.`);
      }
    }
    module.exports = parse;
    parse.parse = parse;
    parse.toClientConfig = toClientConfig;
    parse.parseIntoClientConfig = parseIntoClientConfig;
  }
});

// node_modules/pg/lib/connection-parameters.js
var require_connection_parameters = __commonJS({
  "node_modules/pg/lib/connection-parameters.js"(exports, module) {
    "use strict";
    var dns = __require("dns");
    var defaults2 = require_defaults();
    var parse = require_pg_connection_string().parse;
    var val = function(key, config2, envVar) {
      if (config2[key]) {
        return config2[key];
      }
      if (envVar === void 0) {
        envVar = process.env["PG" + key.toUpperCase()];
      } else if (envVar === false) {
      } else {
        envVar = process.env[envVar];
      }
      return envVar || defaults2[key];
    };
    var readSSLConfigFromEnvironment = function() {
      switch (process.env.PGSSLMODE) {
        case "disable":
          return false;
        case "prefer":
        case "require":
        case "verify-ca":
        case "verify-full":
          return true;
        case "no-verify":
          return { rejectUnauthorized: false };
      }
      return defaults2.ssl;
    };
    var quoteParamValue = function(value) {
      return "'" + ("" + value).replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
    };
    var add = function(params, config2, paramName) {
      const value = config2[paramName];
      if (value !== void 0 && value !== null) {
        params.push(paramName + "=" + quoteParamValue(value));
      }
    };
    var ConnectionParameters = class {
      constructor(config2) {
        config2 = typeof config2 === "string" ? parse(config2) : config2 || {};
        if (config2.connectionString) {
          config2 = Object.assign({}, config2, parse(config2.connectionString));
        }
        this.user = val("user", config2);
        this.database = val("database", config2);
        if (this.database === void 0) {
          this.database = this.user;
        }
        this.port = parseInt(val("port", config2), 10);
        this.host = val("host", config2);
        Object.defineProperty(this, "password", {
          configurable: true,
          enumerable: false,
          writable: true,
          value: val("password", config2)
        });
        this.binary = val("binary", config2);
        this.options = val("options", config2);
        this.ssl = typeof config2.ssl === "undefined" ? readSSLConfigFromEnvironment() : config2.ssl;
        if (typeof this.ssl === "string") {
          if (this.ssl === "true") {
            this.ssl = true;
          }
        }
        if (this.ssl === "no-verify") {
          this.ssl = { rejectUnauthorized: false };
        }
        if (this.ssl && this.ssl.key) {
          Object.defineProperty(this.ssl, "key", {
            enumerable: false
          });
        }
        this.sslnegotiation = val("sslnegotiation", config2, "PGSSLNEGOTIATION");
        if (this.sslnegotiation !== void 0 && this.sslnegotiation !== "postgres" && this.sslnegotiation !== "direct") {
          throw new Error(
            `Invalid sslnegotiation value: "${this.sslnegotiation}". Valid values are "postgres" and "direct".`
          );
        }
        if (this.sslnegotiation === "direct" && !this.ssl) {
          throw new Error("sslnegotiation=direct requires SSL to be enabled");
        }
        this.client_encoding = val("client_encoding", config2);
        this.replication = val("replication", config2);
        this.isDomainSocket = !(this.host || "").indexOf("/");
        this.application_name = val("application_name", config2, "PGAPPNAME");
        this.fallback_application_name = val("fallback_application_name", config2, false);
        this.statement_timeout = val("statement_timeout", config2, false);
        this.lock_timeout = val("lock_timeout", config2, false);
        this.idle_in_transaction_session_timeout = val("idle_in_transaction_session_timeout", config2, false);
        this.query_timeout = val("query_timeout", config2, false);
        if (config2.connectionTimeoutMillis === void 0) {
          this.connect_timeout = process.env.PGCONNECT_TIMEOUT || 0;
        } else {
          this.connect_timeout = Math.floor(config2.connectionTimeoutMillis / 1e3);
        }
        if (config2.keepAlive === false) {
          this.keepalives = 0;
        } else if (config2.keepAlive === true) {
          this.keepalives = 1;
        }
        if (typeof config2.keepAliveInitialDelayMillis === "number") {
          this.keepalives_idle = Math.floor(config2.keepAliveInitialDelayMillis / 1e3);
        }
      }
      getLibpqConnectionString(cb) {
        const params = [];
        add(params, this, "user");
        add(params, this, "password");
        add(params, this, "port");
        add(params, this, "application_name");
        add(params, this, "fallback_application_name");
        add(params, this, "connect_timeout");
        add(params, this, "options");
        const ssl = typeof this.ssl === "object" ? this.ssl : this.ssl ? { sslmode: this.ssl } : {};
        add(params, ssl, "sslmode");
        add(params, ssl, "sslca");
        add(params, ssl, "sslkey");
        add(params, ssl, "sslcert");
        add(params, ssl, "sslrootcert");
        add(params, this, "sslnegotiation");
        if (this.database) {
          params.push("dbname=" + quoteParamValue(this.database));
        }
        if (this.replication) {
          params.push("replication=" + quoteParamValue(this.replication));
        }
        if (this.host) {
          params.push("host=" + quoteParamValue(this.host));
        }
        if (this.isDomainSocket) {
          return cb(null, params.join(" "));
        }
        if (this.client_encoding) {
          params.push("client_encoding=" + quoteParamValue(this.client_encoding));
        }
        dns.lookup(this.host, function(err, address) {
          if (err) return cb(err, null);
          params.push("hostaddr=" + quoteParamValue(address));
          return cb(null, params.join(" "));
        });
      }
    };
    module.exports = ConnectionParameters;
  }
});

// node_modules/pg/lib/result.js
var require_result = __commonJS({
  "node_modules/pg/lib/result.js"(exports, module) {
    "use strict";
    var types2 = require_pg_types();
    var matchRegexp = /^([A-Za-z]+)(?: (\d+))?(?: (\d+))?/;
    var Result2 = class {
      constructor(rowMode, types3) {
        this.command = null;
        this.rowCount = null;
        this.oid = null;
        this.rows = [];
        this.fields = [];
        this._parsers = void 0;
        this._types = types3;
        this.RowCtor = null;
        this.rowAsArray = rowMode === "array";
        if (this.rowAsArray) {
          this.parseRow = this._parseRowAsArray;
        }
        this._prebuiltEmptyResultObject = null;
      }
      // adds a command complete message
      addCommandComplete(msg) {
        let match;
        if (msg.text) {
          match = matchRegexp.exec(msg.text);
        } else {
          match = matchRegexp.exec(msg.command);
        }
        if (match) {
          this.command = match[1];
          if (match[3]) {
            this.oid = parseInt(match[2], 10);
            this.rowCount = parseInt(match[3], 10);
          } else if (match[2]) {
            this.rowCount = parseInt(match[2], 10);
          }
        }
      }
      _parseRowAsArray(rowData) {
        const row = new Array(rowData.length);
        for (let i = 0, len = rowData.length; i < len; i++) {
          const rawValue = rowData[i];
          if (rawValue !== null) {
            row[i] = this._parsers[i](rawValue);
          } else {
            row[i] = null;
          }
        }
        return row;
      }
      parseRow(rowData) {
        const row = { ...this._prebuiltEmptyResultObject };
        for (let i = 0, len = rowData.length; i < len; i++) {
          const rawValue = rowData[i];
          const field = this.fields[i].name;
          if (rawValue !== null) {
            const v = this.fields[i].format === "binary" ? Buffer.from(rawValue) : rawValue;
            row[field] = this._parsers[i](v);
          } else {
            row[field] = null;
          }
        }
        return row;
      }
      addRow(row) {
        this.rows.push(row);
      }
      addFields(fieldDescriptions) {
        this.fields = fieldDescriptions;
        if (this.fields.length) {
          this._parsers = new Array(fieldDescriptions.length);
        }
        const row = /* @__PURE__ */ Object.create(null);
        for (let i = 0; i < fieldDescriptions.length; i++) {
          const desc = fieldDescriptions[i];
          row[desc.name] = null;
          if (this._types) {
            this._parsers[i] = this._types.getTypeParser(desc.dataTypeID, desc.format || "text");
          } else {
            this._parsers[i] = types2.getTypeParser(desc.dataTypeID, desc.format || "text");
          }
        }
        this._prebuiltEmptyResultObject = { ...row };
      }
    };
    module.exports = Result2;
  }
});

// node_modules/pg/lib/query.js
var require_query = __commonJS({
  "node_modules/pg/lib/query.js"(exports, module) {
    "use strict";
    var { EventEmitter } = __require("events");
    var Result2 = require_result();
    var utils = require_utils();
    var Query2 = class extends EventEmitter {
      constructor(config2, values, callback) {
        super();
        config2 = utils.normalizeQueryConfig(config2, values, callback);
        this.text = config2.text;
        this.values = config2.values;
        this.rows = config2.rows;
        this.types = config2.types;
        this.name = config2.name;
        this.queryMode = config2.queryMode;
        this.binary = config2.binary;
        this.portal = config2.portal || "";
        this.callback = config2.callback;
        this._rowMode = config2.rowMode;
        if (process.domain && config2.callback) {
          this.callback = process.domain.bind(config2.callback);
        }
        this._result = new Result2(this._rowMode, this.types);
        this._results = this._result;
        this._canceledDueToError = false;
      }
      requiresPreparation() {
        if (this.queryMode === "extended") {
          return true;
        }
        if (this.name) {
          return true;
        }
        if (this.rows) {
          return true;
        }
        if (!this.text) {
          return false;
        }
        if (!this.values) {
          return false;
        }
        return this.values.length > 0;
      }
      _checkForMultirow() {
        if (this._result.command) {
          if (!Array.isArray(this._results)) {
            this._results = [this._result];
          }
          this._result = new Result2(this._rowMode, this._result._types);
          this._results.push(this._result);
        }
      }
      // associates row metadata from the supplied
      // message with this query object
      // metadata used when parsing row results
      handleRowDescription(msg) {
        this._checkForMultirow();
        this._result.addFields(msg.fields);
        this._accumulateRows = this.callback || !this.listeners("row").length;
      }
      handleDataRow(msg) {
        let row;
        if (this._canceledDueToError) {
          return;
        }
        try {
          row = this._result.parseRow(msg.fields);
        } catch (err) {
          this._canceledDueToError = err;
          return;
        }
        this.emit("row", row, this._result);
        if (this._accumulateRows) {
          this._result.addRow(row);
        }
      }
      handleCommandComplete(msg, connection) {
        this._checkForMultirow();
        this._result.addCommandComplete(msg);
        if (this.rows) {
          connection.sync();
        }
      }
      // if a named prepared statement is created with empty query text
      // the backend will send an emptyQuery message but *not* a command complete message
      // since we pipeline sync immediately after execute we don't need to do anything here
      // unless we have rows specified, in which case we did not pipeline the initial sync call
      handleEmptyQuery(connection) {
        if (this.rows) {
          connection.sync();
        }
      }
      handleError(err, connection) {
        if (this._canceledDueToError) {
          err = this._canceledDueToError;
          this._canceledDueToError = false;
        }
        if (this.callback) {
          return this.callback(err);
        }
        this.emit("error", err);
      }
      handleReadyForQuery(con) {
        if (this._canceledDueToError) {
          return this.handleError(this._canceledDueToError, con);
        }
        if (this.callback) {
          try {
            this.callback(null, this._results);
          } catch (err) {
            process.nextTick(() => {
              throw err;
            });
          }
        }
        this.emit("end", this._results);
      }
      submit(connection) {
        if (typeof this.text !== "string" && typeof this.name !== "string") {
          return new Error("A query must have either text or a name. Supplying neither is unsupported.");
        }
        const previous = connection.parsedStatements[this.name] || connection.submittedNamedStatements[this.name];
        if (this.text && previous && this.text !== previous) {
          return new Error(`Prepared statements must be unique - '${this.name}' was used for a different statement`);
        }
        if (this.values && !Array.isArray(this.values)) {
          return new Error("Query values must be an array");
        }
        if (this.requiresPreparation()) {
          connection.stream.cork && connection.stream.cork();
          try {
            this.prepare(connection);
          } finally {
            connection.stream.uncork && connection.stream.uncork();
          }
        } else {
          connection.query(this.text);
        }
        return null;
      }
      hasBeenParsed(connection) {
        return this.name && (connection.parsedStatements[this.name] !== void 0 || connection.submittedNamedStatements[this.name] !== void 0);
      }
      handlePortalSuspended(connection) {
        this._getRows(connection, this.rows);
      }
      _getRows(connection, rows) {
        connection.execute({
          portal: this.portal,
          rows
        });
        if (!rows) {
          connection.sync();
        } else {
          connection.flush();
        }
      }
      // http://developer.postgresql.org/pgdocs/postgres/protocol-flow.html#PROTOCOL-FLOW-EXT-QUERY
      prepare(connection) {
        if (!this.hasBeenParsed(connection)) {
          connection.parse({
            text: this.text,
            name: this.name,
            types: this.types
          });
          if (this.name) {
            connection.submittedNamedStatements[this.name] = this.text;
          }
        }
        try {
          connection.bind({
            portal: this.portal,
            statement: this.name,
            values: this.values,
            binary: this.binary,
            valueMapper: utils.prepareValue
          });
        } catch (err) {
          connection.close({ type: "S", name: this.name });
          connection.sync();
          this.handleError(err, connection);
          return;
        }
        connection.describe({
          type: "P",
          name: this.portal || ""
        });
        this._getRows(connection, this.rows);
      }
      handleCopyInResponse(connection) {
        connection.sendCopyFail("No source stream defined");
      }
      handleCopyData(msg, connection) {
      }
    };
    module.exports = Query2;
  }
});

// node_modules/pg-protocol/dist/messages.js
var require_messages = __commonJS({
  "node_modules/pg-protocol/dist/messages.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.NoticeMessage = exports.DataRowMessage = exports.CommandCompleteMessage = exports.ReadyForQueryMessage = exports.NotificationResponseMessage = exports.BackendKeyDataMessage = exports.AuthenticationMD5Password = exports.ParameterStatusMessage = exports.ParameterDescriptionMessage = exports.RowDescriptionMessage = exports.Field = exports.CopyResponse = exports.CopyDataMessage = exports.DatabaseError = exports.copyDone = exports.emptyQuery = exports.replicationStart = exports.portalSuspended = exports.noData = exports.closeComplete = exports.bindComplete = exports.parseComplete = void 0;
    exports.parseComplete = {
      name: "parseComplete",
      length: 5
    };
    exports.bindComplete = {
      name: "bindComplete",
      length: 5
    };
    exports.closeComplete = {
      name: "closeComplete",
      length: 5
    };
    exports.noData = {
      name: "noData",
      length: 5
    };
    exports.portalSuspended = {
      name: "portalSuspended",
      length: 5
    };
    exports.replicationStart = {
      name: "replicationStart",
      length: 4
    };
    exports.emptyQuery = {
      name: "emptyQuery",
      length: 4
    };
    exports.copyDone = {
      name: "copyDone",
      length: 4
    };
    var DatabaseError2 = class extends Error {
      constructor(message, length, name) {
        super(message);
        this.length = length;
        this.name = name;
      }
    };
    exports.DatabaseError = DatabaseError2;
    var CopyDataMessage = class {
      constructor(length, chunk) {
        this.length = length;
        this.chunk = chunk;
        this.name = "copyData";
      }
    };
    exports.CopyDataMessage = CopyDataMessage;
    var CopyResponse = class {
      constructor(length, name, binary, columnCount) {
        this.length = length;
        this.name = name;
        this.binary = binary;
        this.columnTypes = new Array(columnCount);
      }
    };
    exports.CopyResponse = CopyResponse;
    var Field = class {
      constructor(name, tableID, columnID, dataTypeID, dataTypeSize, dataTypeModifier, format) {
        this.name = name;
        this.tableID = tableID;
        this.columnID = columnID;
        this.dataTypeID = dataTypeID;
        this.dataTypeSize = dataTypeSize;
        this.dataTypeModifier = dataTypeModifier;
        this.format = format;
      }
    };
    exports.Field = Field;
    var RowDescriptionMessage = class {
      constructor(length, fieldCount) {
        this.length = length;
        this.fieldCount = fieldCount;
        this.name = "rowDescription";
        this.fields = new Array(this.fieldCount);
      }
    };
    exports.RowDescriptionMessage = RowDescriptionMessage;
    var ParameterDescriptionMessage = class {
      constructor(length, parameterCount) {
        this.length = length;
        this.parameterCount = parameterCount;
        this.name = "parameterDescription";
        this.dataTypeIDs = new Array(this.parameterCount);
      }
    };
    exports.ParameterDescriptionMessage = ParameterDescriptionMessage;
    var ParameterStatusMessage = class {
      constructor(length, parameterName, parameterValue) {
        this.length = length;
        this.parameterName = parameterName;
        this.parameterValue = parameterValue;
        this.name = "parameterStatus";
      }
    };
    exports.ParameterStatusMessage = ParameterStatusMessage;
    var AuthenticationMD5Password = class {
      constructor(length, salt) {
        this.length = length;
        this.salt = salt;
        this.name = "authenticationMD5Password";
      }
    };
    exports.AuthenticationMD5Password = AuthenticationMD5Password;
    var BackendKeyDataMessage = class {
      constructor(length, processID, secretKey) {
        this.length = length;
        this.processID = processID;
        this.secretKey = secretKey;
        this.name = "backendKeyData";
      }
    };
    exports.BackendKeyDataMessage = BackendKeyDataMessage;
    var NotificationResponseMessage = class {
      constructor(length, processId, channel, payload) {
        this.length = length;
        this.processId = processId;
        this.channel = channel;
        this.payload = payload;
        this.name = "notification";
      }
    };
    exports.NotificationResponseMessage = NotificationResponseMessage;
    var ReadyForQueryMessage = class {
      constructor(length, status) {
        this.length = length;
        this.status = status;
        this.name = "readyForQuery";
      }
    };
    exports.ReadyForQueryMessage = ReadyForQueryMessage;
    var CommandCompleteMessage = class {
      constructor(length, text) {
        this.length = length;
        this.text = text;
        this.name = "commandComplete";
      }
    };
    exports.CommandCompleteMessage = CommandCompleteMessage;
    var DataRowMessage = class {
      constructor(length, fields) {
        this.length = length;
        this.fields = fields;
        this.name = "dataRow";
        this.fieldCount = fields.length;
      }
    };
    exports.DataRowMessage = DataRowMessage;
    var NoticeMessage = class {
      constructor(length, message) {
        this.length = length;
        this.message = message;
        this.name = "notice";
      }
    };
    exports.NoticeMessage = NoticeMessage;
  }
});

// node_modules/pg-protocol/dist/buffer-writer.js
var require_buffer_writer = __commonJS({
  "node_modules/pg-protocol/dist/buffer-writer.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Writer = void 0;
    var Writer = class {
      constructor(size = 256) {
        this.size = size;
        this.offset = 5;
        this.headerPosition = 0;
        this.buffer = Buffer.allocUnsafe(size);
      }
      ensure(size) {
        const remaining = this.buffer.length - this.offset;
        if (remaining < size) {
          const oldBuffer = this.buffer;
          const newSize = oldBuffer.length + (oldBuffer.length >> 1) + size;
          this.buffer = Buffer.allocUnsafe(newSize);
          oldBuffer.copy(this.buffer, 0, 0, this.offset);
        }
      }
      addInt32(num) {
        this.ensure(4);
        this.buffer[this.offset++] = num >>> 24 & 255;
        this.buffer[this.offset++] = num >>> 16 & 255;
        this.buffer[this.offset++] = num >>> 8 & 255;
        this.buffer[this.offset++] = num >>> 0 & 255;
        return this;
      }
      addInt16(num) {
        this.ensure(2);
        this.buffer[this.offset++] = num >>> 8 & 255;
        this.buffer[this.offset++] = num >>> 0 & 255;
        return this;
      }
      addCString(string) {
        if (!string) {
          this.ensure(1);
        } else {
          const len = Buffer.byteLength(string);
          this.ensure(len + 1);
          this.buffer.write(string, this.offset, "utf-8");
          this.offset += len;
        }
        this.buffer[this.offset++] = 0;
        return this;
      }
      addString(string = "") {
        const len = Buffer.byteLength(string);
        this.ensure(len);
        this.buffer.write(string, this.offset);
        this.offset += len;
        return this;
      }
      // Write an Int32 byte-length prefix immediately followed by the string's UTF-8
      // bytes. Postgres' Bind wire format prefixes every parameter with its length,
      // and doing it in one method computes Buffer.byteLength ONCE — the previous
      // `addInt32(Buffer.byteLength(s)).addString(s)` pairing scanned the string
      // three times (byteLength for the prefix, byteLength again inside addString,
      // then the encode), which is costly for large text parameters.
      addInt32PrefixedString(string) {
        const len = Buffer.byteLength(string);
        this.ensure(4 + len);
        const buffer = this.buffer;
        let offset = this.offset;
        buffer[offset++] = len >>> 24 & 255;
        buffer[offset++] = len >>> 16 & 255;
        buffer[offset++] = len >>> 8 & 255;
        buffer[offset++] = len >>> 0 & 255;
        buffer.write(string, offset, "utf-8");
        this.offset = offset + len;
        return this;
      }
      add(otherBuffer) {
        this.ensure(otherBuffer.length);
        otherBuffer.copy(this.buffer, this.offset);
        this.offset += otherBuffer.length;
        return this;
      }
      /**
       * Appends an uninitialized block of {@link size} bytes to the buffer and returns its offset.
       */
      reserveUnsafe(size) {
        const offset = this.offset;
        this.ensure(size);
        this.offset += size;
        return offset;
      }
      join(code) {
        if (code) {
          this.buffer[this.headerPosition] = code;
          const length = this.offset - (this.headerPosition + 1);
          this.buffer.writeInt32BE(length, this.headerPosition + 1);
        }
        return this.buffer.slice(code ? 0 : 5, this.offset);
      }
      flush(code) {
        const result = this.join(code);
        this.offset = 5;
        this.headerPosition = 0;
        this.buffer = Buffer.allocUnsafe(this.size);
        return result;
      }
      clear() {
        this.offset = 5;
        this.headerPosition = 0;
      }
    };
    exports.Writer = Writer;
  }
});

// node_modules/pg-protocol/dist/serializer.js
var require_serializer = __commonJS({
  "node_modules/pg-protocol/dist/serializer.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.serialize = void 0;
    var buffer_writer_1 = require_buffer_writer();
    var writer = new buffer_writer_1.Writer();
    var startup = (opts) => {
      writer.addInt16(3).addInt16(0);
      for (const key of Object.keys(opts)) {
        writer.addCString(key).addCString(opts[key]);
      }
      writer.addCString("client_encoding").addCString("UTF8");
      const bodyBuffer = writer.addCString("").flush();
      const length = bodyBuffer.length + 4;
      return new buffer_writer_1.Writer().addInt32(length).add(bodyBuffer).flush();
    };
    var requestSsl = () => {
      const response = Buffer.allocUnsafe(8);
      response.writeInt32BE(8, 0);
      response.writeInt32BE(80877103, 4);
      return response;
    };
    var password = (password2) => {
      return writer.addCString(password2).flush(
        112
        /* code.startup */
      );
    };
    var sendSASLInitialResponseMessage = function(mechanism, initialResponse) {
      writer.addCString(mechanism).addInt32PrefixedString(initialResponse);
      return writer.flush(
        112
        /* code.startup */
      );
    };
    var sendSCRAMClientFinalMessage = function(additionalData) {
      return writer.addString(additionalData).flush(
        112
        /* code.startup */
      );
    };
    var query = (text) => {
      return writer.addCString(text).flush(
        81
        /* code.query */
      );
    };
    var emptyArray = [];
    var parse = (query2) => {
      const name = query2.name || "";
      if (name.length > 63) {
        console.error("Warning! Postgres only supports 63 characters for query names.");
        console.error("You supplied %s (%s)", name, name.length);
        console.error("This can cause conflicts and silent errors executing queries");
      }
      const types2 = query2.types || emptyArray;
      const len = types2.length;
      const buffer = writer.addCString(name).addCString(query2.text).addInt16(len);
      for (let i = 0; i < len; i++) {
        buffer.addInt32(types2[i]);
      }
      return writer.flush(
        80
        /* code.parse */
      );
    };
    var writeValues = function(values, valueMapper, formatsOffset) {
      const len = values.length;
      for (let i = 0; i < len; i++) {
        const mappedVal = valueMapper ? valueMapper(values[i], i) : values[i];
        let formatByte = 0;
        if (mappedVal == null) {
          writer.addInt32(-1);
        } else if (mappedVal instanceof Buffer) {
          formatByte = 1;
          writer.addInt32(mappedVal.length);
          writer.add(mappedVal);
        } else {
          writer.addInt32PrefixedString(mappedVal);
        }
        const buf = writer.buffer;
        buf[formatsOffset++] = 0;
        buf[formatsOffset++] = formatByte;
      }
    };
    var bind = (config2 = {}) => {
      const portal = config2.portal || "";
      const statement = config2.statement || "";
      const binary = config2.binary || false;
      const values = config2.values || emptyArray;
      const len = values.length;
      writer.addCString(portal).addCString(statement);
      writer.addInt16(len);
      const formatsOffset = writer.reserveUnsafe(len * 2);
      writer.addInt16(len);
      try {
        writeValues(values, config2.valueMapper, formatsOffset);
      } catch (err) {
        writer.clear();
        throw err;
      }
      writer.addInt16(1);
      writer.addInt16(
        binary ? 1 : 0
        /* ParamType.STRING */
      );
      return writer.flush(
        66
        /* code.bind */
      );
    };
    var emptyExecute = Buffer.from([69, 0, 0, 0, 9, 0, 0, 0, 0, 0]);
    var execute = (config2) => {
      if (!config2 || !config2.portal && !config2.rows) {
        return emptyExecute;
      }
      const portal = config2.portal || "";
      const rows = config2.rows || 0;
      const portalLength = Buffer.byteLength(portal);
      const len = 4 + portalLength + 1 + 4;
      const buff = Buffer.allocUnsafe(1 + len);
      buff[0] = 69;
      buff.writeInt32BE(len, 1);
      buff.write(portal, 5, "utf-8");
      buff[portalLength + 5] = 0;
      buff.writeUInt32BE(rows, buff.length - 4);
      return buff;
    };
    var cancel = (processID, secretKey) => {
      const buffer = Buffer.allocUnsafe(16);
      buffer.writeInt32BE(16, 0);
      buffer.writeInt16BE(1234, 4);
      buffer.writeInt16BE(5678, 6);
      buffer.writeInt32BE(processID, 8);
      buffer.writeInt32BE(secretKey, 12);
      return buffer;
    };
    var cstringMessage = (code, string) => {
      const stringLen = Buffer.byteLength(string);
      const len = 4 + stringLen + 1;
      const buffer = Buffer.allocUnsafe(1 + len);
      buffer[0] = code;
      buffer.writeInt32BE(len, 1);
      buffer.write(string, 5, "utf-8");
      buffer[len] = 0;
      return buffer;
    };
    var emptyDescribePortal = writer.addCString("P").flush(
      68
      /* code.describe */
    );
    var emptyDescribeStatement = writer.addCString("S").flush(
      68
      /* code.describe */
    );
    var describe = (msg) => {
      return msg.name ? cstringMessage(68, `${msg.type}${msg.name || ""}`) : msg.type === "P" ? emptyDescribePortal : emptyDescribeStatement;
    };
    var close = (msg) => {
      const text = `${msg.type}${msg.name || ""}`;
      return cstringMessage(67, text);
    };
    var copyData = (chunk) => {
      return writer.add(chunk).flush(
        100
        /* code.copyFromChunk */
      );
    };
    var copyFail = (message) => {
      return cstringMessage(102, message);
    };
    var codeOnlyBuffer = (code) => Buffer.from([code, 0, 0, 0, 4]);
    var flushBuffer = codeOnlyBuffer(
      72
      /* code.flush */
    );
    var syncBuffer = codeOnlyBuffer(
      83
      /* code.sync */
    );
    var endBuffer = codeOnlyBuffer(
      88
      /* code.end */
    );
    var copyDoneBuffer = codeOnlyBuffer(
      99
      /* code.copyDone */
    );
    var serialize = {
      startup,
      password,
      requestSsl,
      sendSASLInitialResponseMessage,
      sendSCRAMClientFinalMessage,
      query,
      parse,
      bind,
      execute,
      describe,
      close,
      flush: () => flushBuffer,
      sync: () => syncBuffer,
      end: () => endBuffer,
      copyData,
      copyDone: () => copyDoneBuffer,
      copyFail,
      cancel
    };
    exports.serialize = serialize;
  }
});

// node_modules/pg-protocol/dist/buffer-reader.js
var require_buffer_reader = __commonJS({
  "node_modules/pg-protocol/dist/buffer-reader.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.BufferReader = void 0;
    var BufferReader = class {
      constructor(offset = 0) {
        this.offset = offset;
        this.buffer = Buffer.allocUnsafe(0);
        this.encoding = "utf-8";
      }
      setBuffer(offset, buffer) {
        this.offset = offset;
        this.buffer = buffer;
      }
      int16() {
        const result = this.buffer.readInt16BE(this.offset);
        this.offset += 2;
        return result;
      }
      byte() {
        const result = this.buffer[this.offset];
        this.offset++;
        return result;
      }
      int32() {
        const result = this.buffer.readInt32BE(this.offset);
        this.offset += 4;
        return result;
      }
      uint32() {
        const result = this.buffer.readUInt32BE(this.offset);
        this.offset += 4;
        return result;
      }
      string(length) {
        const result = this.buffer.toString(this.encoding, this.offset, this.offset + length);
        this.offset += length;
        return result;
      }
      cstring() {
        const start = this.offset;
        let end = start;
        while (this.buffer[end++]) {
        }
        this.offset = end;
        return this.buffer.toString(this.encoding, start, end - 1);
      }
      bytes(length) {
        const result = this.buffer.slice(this.offset, this.offset + length);
        this.offset += length;
        return result;
      }
    };
    exports.BufferReader = BufferReader;
  }
});

// node_modules/pg-protocol/dist/parser.js
var require_parser = __commonJS({
  "node_modules/pg-protocol/dist/parser.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.Parser = void 0;
    var messages_1 = require_messages();
    var buffer_reader_1 = require_buffer_reader();
    var CODE_LENGTH = 1;
    var LEN_LENGTH = 4;
    var HEADER_LENGTH = CODE_LENGTH + LEN_LENGTH;
    var LATEINIT_LENGTH = -1;
    var emptyBuffer = Buffer.allocUnsafe(0);
    var Parser = class {
      constructor(opts) {
        this.buffer = emptyBuffer;
        this.bufferLength = 0;
        this.bufferOffset = 0;
        this.reader = new buffer_reader_1.BufferReader();
        if ((opts === null || opts === void 0 ? void 0 : opts.mode) === "binary") {
          throw new Error("Binary mode not supported yet");
        }
        this.mode = (opts === null || opts === void 0 ? void 0 : opts.mode) || "text";
      }
      parse(buffer, callback) {
        this.mergeBuffer(buffer);
        const bufferFullLength = this.bufferOffset + this.bufferLength;
        let offset = this.bufferOffset;
        while (offset + HEADER_LENGTH <= bufferFullLength) {
          const code = this.buffer[offset];
          const length = this.buffer.readUInt32BE(offset + CODE_LENGTH);
          const fullMessageLength = CODE_LENGTH + length;
          if (fullMessageLength + offset <= bufferFullLength) {
            const message = this.handlePacket(offset + HEADER_LENGTH, code, length, this.buffer);
            callback(message);
            offset += fullMessageLength;
          } else {
            break;
          }
        }
        if (offset === bufferFullLength) {
          this.buffer = emptyBuffer;
          this.bufferLength = 0;
          this.bufferOffset = 0;
        } else {
          this.bufferLength = bufferFullLength - offset;
          this.bufferOffset = offset;
        }
      }
      mergeBuffer(buffer) {
        if (this.bufferLength > 0) {
          const newLength = this.bufferLength + buffer.byteLength;
          const newFullLength = newLength + this.bufferOffset;
          if (newFullLength > this.buffer.byteLength) {
            let newBuffer;
            if (newLength <= this.buffer.byteLength && this.bufferOffset >= this.bufferLength) {
              newBuffer = this.buffer;
            } else {
              let newBufferLength = this.buffer.byteLength * 2;
              while (newLength >= newBufferLength) {
                newBufferLength *= 2;
              }
              newBuffer = Buffer.allocUnsafe(newBufferLength);
            }
            this.buffer.copy(newBuffer, 0, this.bufferOffset, this.bufferOffset + this.bufferLength);
            this.buffer = newBuffer;
            this.bufferOffset = 0;
          }
          buffer.copy(this.buffer, this.bufferOffset + this.bufferLength);
          this.bufferLength = newLength;
        } else {
          this.buffer = buffer;
          this.bufferOffset = 0;
          this.bufferLength = buffer.byteLength;
        }
      }
      handlePacket(offset, code, length, bytes) {
        const { reader } = this;
        reader.setBuffer(offset, bytes);
        let message;
        switch (code) {
          case 50:
            message = messages_1.bindComplete;
            break;
          case 49:
            message = messages_1.parseComplete;
            break;
          case 51:
            message = messages_1.closeComplete;
            break;
          case 110:
            message = messages_1.noData;
            break;
          case 115:
            message = messages_1.portalSuspended;
            break;
          case 99:
            message = messages_1.copyDone;
            break;
          case 87:
            message = messages_1.replicationStart;
            break;
          case 73:
            message = messages_1.emptyQuery;
            break;
          case 68:
            message = parseDataRowMessage(reader);
            break;
          case 67:
            message = parseCommandCompleteMessage(reader);
            break;
          case 90:
            message = parseReadyForQueryMessage(reader);
            break;
          case 65:
            message = parseNotificationMessage(reader);
            break;
          case 82:
            message = parseAuthenticationResponse(reader, length);
            break;
          case 83:
            message = parseParameterStatusMessage(reader);
            break;
          case 75:
            message = parseBackendKeyData(reader);
            break;
          case 69:
            message = parseErrorMessage(reader, "error");
            break;
          case 78:
            message = parseErrorMessage(reader, "notice");
            break;
          case 84:
            message = parseRowDescriptionMessage(reader);
            break;
          case 116:
            message = parseParameterDescriptionMessage(reader);
            break;
          case 71:
            message = parseCopyInMessage(reader);
            break;
          case 72:
            message = parseCopyOutMessage(reader);
            break;
          case 100:
            message = parseCopyData(reader, length);
            break;
          default:
            return new messages_1.DatabaseError("received invalid response: " + code.toString(16), length, "error");
        }
        reader.setBuffer(0, emptyBuffer);
        message.length = length;
        return message;
      }
    };
    exports.Parser = Parser;
    var parseReadyForQueryMessage = (reader) => {
      const status = reader.string(1);
      return new messages_1.ReadyForQueryMessage(LATEINIT_LENGTH, status);
    };
    var parseCommandCompleteMessage = (reader) => {
      const text = reader.cstring();
      return new messages_1.CommandCompleteMessage(LATEINIT_LENGTH, text);
    };
    var parseCopyData = (reader, length) => {
      const chunk = reader.bytes(length - 4);
      return new messages_1.CopyDataMessage(LATEINIT_LENGTH, chunk);
    };
    var parseCopyInMessage = (reader) => parseCopyMessage(reader, "copyInResponse");
    var parseCopyOutMessage = (reader) => parseCopyMessage(reader, "copyOutResponse");
    var parseCopyMessage = (reader, messageName) => {
      const isBinary = reader.byte() !== 0;
      const columnCount = reader.int16();
      const message = new messages_1.CopyResponse(LATEINIT_LENGTH, messageName, isBinary, columnCount);
      for (let i = 0; i < columnCount; i++) {
        message.columnTypes[i] = reader.int16();
      }
      return message;
    };
    var parseNotificationMessage = (reader) => {
      const processId = reader.int32();
      const channel = reader.cstring();
      const payload = reader.cstring();
      return new messages_1.NotificationResponseMessage(LATEINIT_LENGTH, processId, channel, payload);
    };
    var parseRowDescriptionMessage = (reader) => {
      const fieldCount = reader.int16();
      const message = new messages_1.RowDescriptionMessage(LATEINIT_LENGTH, fieldCount);
      for (let i = 0; i < fieldCount; i++) {
        message.fields[i] = parseField(reader);
      }
      return message;
    };
    var parseField = (reader) => {
      const name = reader.cstring();
      const tableID = reader.uint32();
      const columnID = reader.int16();
      const dataTypeID = reader.uint32();
      const dataTypeSize = reader.int16();
      const dataTypeModifier = reader.int32();
      const mode = reader.int16() === 0 ? "text" : "binary";
      return new messages_1.Field(name, tableID, columnID, dataTypeID, dataTypeSize, dataTypeModifier, mode);
    };
    var parseParameterDescriptionMessage = (reader) => {
      const parameterCount = reader.int16();
      const message = new messages_1.ParameterDescriptionMessage(LATEINIT_LENGTH, parameterCount);
      for (let i = 0; i < parameterCount; i++) {
        message.dataTypeIDs[i] = reader.uint32();
      }
      return message;
    };
    var parseDataRowMessage = (reader) => {
      const fieldCount = reader.int16();
      const fields = new Array(fieldCount);
      for (let i = 0; i < fieldCount; i++) {
        const len = reader.int32();
        fields[i] = len === -1 ? null : reader.string(len);
      }
      return new messages_1.DataRowMessage(LATEINIT_LENGTH, fields);
    };
    var parseParameterStatusMessage = (reader) => {
      const name = reader.cstring();
      const value = reader.cstring();
      return new messages_1.ParameterStatusMessage(LATEINIT_LENGTH, name, value);
    };
    var parseBackendKeyData = (reader) => {
      const processID = reader.int32();
      const secretKey = reader.int32();
      return new messages_1.BackendKeyDataMessage(LATEINIT_LENGTH, processID, secretKey);
    };
    var parseAuthenticationResponse = (reader, length) => {
      const code = reader.int32();
      const message = {
        name: "authenticationOk",
        length
      };
      switch (code) {
        case 0:
          break;
        case 3:
          if (message.length === 8) {
            message.name = "authenticationCleartextPassword";
          }
          break;
        case 5:
          if (message.length === 12) {
            message.name = "authenticationMD5Password";
            const salt = reader.bytes(4);
            return new messages_1.AuthenticationMD5Password(LATEINIT_LENGTH, salt);
          }
          break;
        case 10:
          {
            message.name = "authenticationSASL";
            message.mechanisms = [];
            let mechanism;
            do {
              mechanism = reader.cstring();
              if (mechanism) {
                message.mechanisms.push(mechanism);
              }
            } while (mechanism);
          }
          break;
        case 11:
          message.name = "authenticationSASLContinue";
          message.data = reader.string(length - 8);
          break;
        case 12:
          message.name = "authenticationSASLFinal";
          message.data = reader.string(length - 8);
          break;
        default:
          throw new Error("Unknown authenticationOk message type " + code);
      }
      return message;
    };
    var parseErrorMessage = (reader, name) => {
      const fields = {};
      let fieldType = reader.string(1);
      while (fieldType !== "\0") {
        fields[fieldType] = reader.cstring();
        fieldType = reader.string(1);
      }
      const messageValue = fields.M;
      const message = name === "notice" ? new messages_1.NoticeMessage(LATEINIT_LENGTH, messageValue) : new messages_1.DatabaseError(messageValue, LATEINIT_LENGTH, name);
      message.severity = fields.S;
      message.code = fields.C;
      message.detail = fields.D;
      message.hint = fields.H;
      message.position = fields.P;
      message.internalPosition = fields.p;
      message.internalQuery = fields.q;
      message.where = fields.W;
      message.schema = fields.s;
      message.table = fields.t;
      message.column = fields.c;
      message.dataType = fields.d;
      message.constraint = fields.n;
      message.file = fields.F;
      message.line = fields.L;
      message.routine = fields.R;
      return message;
    };
  }
});

// node_modules/pg-protocol/dist/index.js
var require_dist = __commonJS({
  "node_modules/pg-protocol/dist/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.DatabaseError = exports.serialize = void 0;
    exports.parse = parse;
    var messages_1 = require_messages();
    Object.defineProperty(exports, "DatabaseError", { enumerable: true, get: function() {
      return messages_1.DatabaseError;
    } });
    var serializer_1 = require_serializer();
    Object.defineProperty(exports, "serialize", { enumerable: true, get: function() {
      return serializer_1.serialize;
    } });
    var parser_1 = require_parser();
    function parse(stream, callback) {
      const parser = new parser_1.Parser();
      stream.on("data", (buffer) => parser.parse(buffer, callback));
      return new Promise((resolve) => stream.on("end", () => resolve()));
    }
  }
});

// node_modules/pg-cloudflare/dist/empty.js
var require_empty = __commonJS({
  "node_modules/pg-cloudflare/dist/empty.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.default = {};
  }
});

// node_modules/pg/lib/stream.js
var require_stream = __commonJS({
  "node_modules/pg/lib/stream.js"(exports, module) {
    var { getStream, getSecureStream } = getStreamFuncs();
    module.exports = {
      /**
       * Get a socket stream compatible with the current runtime environment.
       * @returns {Duplex}
       */
      getStream,
      /**
       * Get a TLS secured socket, compatible with the current environment,
       * using the socket and other settings given in `options`.
       * @returns {Duplex}
       */
      getSecureStream
    };
    function getNodejsStreamFuncs() {
      function getStream2(ssl) {
        const net = __require("net");
        return new net.Socket();
      }
      function getSecureStream2(options) {
        const tls = __require("tls");
        return tls.connect(options);
      }
      return {
        getStream: getStream2,
        getSecureStream: getSecureStream2
      };
    }
    function getCloudflareStreamFuncs() {
      function getStream2(ssl) {
        const { CloudflareSocket } = require_empty();
        return new CloudflareSocket(ssl);
      }
      function getSecureStream2(options) {
        options.socket.startTls(options);
        return options.socket;
      }
      return {
        getStream: getStream2,
        getSecureStream: getSecureStream2
      };
    }
    function isCloudflareRuntime() {
      if (typeof navigator === "object" && navigator !== null && typeof navigator.userAgent === "string") {
        return navigator.userAgent === "Cloudflare-Workers";
      }
      if (typeof Response === "function") {
        const resp = new Response(null, { cf: { thing: true } });
        if (typeof resp.cf === "object" && resp.cf !== null && resp.cf.thing) {
          return true;
        }
      }
      return false;
    }
    function getStreamFuncs() {
      if (isCloudflareRuntime()) {
        return getCloudflareStreamFuncs();
      }
      return getNodejsStreamFuncs();
    }
  }
});

// node_modules/pg/lib/connection.js
var require_connection = __commonJS({
  "node_modules/pg/lib/connection.js"(exports, module) {
    "use strict";
    var EventEmitter = __require("events").EventEmitter;
    var { parse, serialize } = require_dist();
    var stream = require_stream();
    var { getStream } = stream;
    var flushBuffer = serialize.flush();
    var syncBuffer = serialize.sync();
    var endBuffer = serialize.end();
    var Connection2 = class extends EventEmitter {
      constructor(config2) {
        super();
        config2 = config2 || {};
        this.stream = config2.stream || getStream(config2.ssl);
        if (typeof this.stream === "function") {
          this.stream = this.stream(config2);
        }
        this._keepAlive = config2.keepAlive;
        this._keepAliveInitialDelayMillis = config2.keepAliveInitialDelayMillis;
        this.parsedStatements = {};
        this.submittedNamedStatements = {};
        this.ssl = config2.ssl || false;
        this.sslNegotiation = config2.sslNegotiation || "postgres";
        this._ending = false;
        this._emitMessage = false;
        const self = this;
        this.on("newListener", function(eventName) {
          if (eventName === "message") {
            self._emitMessage = true;
          }
        });
      }
      connect(port, host) {
        const self = this;
        this._connecting = true;
        this.stream.setNoDelay(true);
        this.stream.connect(port, host);
        this.stream.once("connect", function() {
          if (self._keepAlive) {
            self.stream.setKeepAlive(true, self._keepAliveInitialDelayMillis);
          }
          self.emit("connect");
        });
        const reportStreamError = function(error) {
          if (self._ending && (error.code === "ECONNRESET" || error.code === "EPIPE")) {
            return;
          }
          self.emit("error", error);
        };
        this.stream.on("error", reportStreamError);
        this.stream.on("close", function() {
          self.emit("end");
        });
        if (!this.ssl) {
          return this.attachListeners(this.stream);
        }
        if (this.sslNegotiation === "direct") {
          return this.stream.once("connect", function() {
            self.upgradeToSSL(host, reportStreamError);
          });
        }
        this.stream.once("data", function(buffer) {
          const responseCode = buffer.toString("utf8");
          switch (responseCode) {
            case "S":
              break;
            case "N":
              self.stream.end();
              return self.emit("error", new Error("The server does not support SSL connections"));
            default:
              self.stream.end();
              return self.emit("error", new Error("There was an error establishing an SSL connection"));
          }
          self.upgradeToSSL(host, reportStreamError);
        });
      }
      upgradeToSSL(host, reportStreamError) {
        const self = this;
        const options = {
          socket: self.stream,
          // tls.connect checks the server identity against `servername`, falling
          // back to `host` and then to 'localhost'. `servername` must stay unset
          // for IP addresses (see below), so `host` is needed to keep certificate
          // validation working when connecting to an IP address.
          host
        };
        if (self.ssl !== true) {
          Object.assign(options, self.ssl);
          if ("key" in self.ssl) {
            options.key = self.ssl.key;
          }
        }
        if (self.sslNegotiation === "direct") {
          options.ALPNProtocols = ["postgresql"];
        }
        const net = __require("net");
        if (net.isIP && net.isIP(host) === 0) {
          options.servername = host;
        }
        try {
          self.stream = stream.getSecureStream(options);
        } catch (err) {
          return self.emit("error", err);
        }
        self.attachListeners(self.stream);
        self.stream.on("error", reportStreamError);
        self.emit("sslconnect");
      }
      attachListeners(stream2) {
        parse(stream2, (msg) => {
          const eventName = msg.name === "error" ? "errorMessage" : msg.name;
          if (this._emitMessage) {
            this.emit("message", msg);
          }
          this.emit(eventName, msg);
        });
      }
      requestSsl() {
        this.stream.write(serialize.requestSsl());
      }
      startup(config2) {
        this.stream.write(serialize.startup(config2));
      }
      cancel(processID, secretKey) {
        this._send(serialize.cancel(processID, secretKey));
      }
      password(password) {
        this._send(serialize.password(password));
      }
      sendSASLInitialResponseMessage(mechanism, initialResponse) {
        this._send(serialize.sendSASLInitialResponseMessage(mechanism, initialResponse));
      }
      sendSCRAMClientFinalMessage(additionalData) {
        this._send(serialize.sendSCRAMClientFinalMessage(additionalData));
      }
      _send(buffer) {
        if (!this.stream.writable) {
          return false;
        }
        return this.stream.write(buffer);
      }
      query(text) {
        this._send(serialize.query(text));
      }
      // send parse message
      parse(query) {
        this._send(serialize.parse(query));
      }
      // send bind message
      bind(config2) {
        this._send(serialize.bind(config2));
      }
      // send execute message
      execute(config2) {
        this._send(serialize.execute(config2));
      }
      flush() {
        if (this.stream.writable) {
          this.stream.write(flushBuffer);
        }
      }
      sync() {
        this._send(syncBuffer);
      }
      ref() {
        this.stream.ref();
      }
      unref() {
        this.stream.unref();
      }
      end() {
        this._ending = true;
        if (!this._connecting || !this.stream.writable) {
          this.stream.end();
          return;
        }
        return this.stream.write(endBuffer, () => {
          this.stream.end();
        });
      }
      close(msg) {
        this._send(serialize.close(msg));
      }
      describe(msg) {
        this._send(serialize.describe(msg));
      }
      sendCopyFromChunk(chunk) {
        this._send(serialize.copyData(chunk));
      }
      endCopyFrom() {
        this._send(serialize.copyDone());
      }
      sendCopyFail(msg) {
        this._send(serialize.copyFail(msg));
      }
    };
    module.exports = Connection2;
  }
});

// node_modules/split2/index.js
var require_split2 = __commonJS({
  "node_modules/split2/index.js"(exports, module) {
    "use strict";
    var { Transform } = __require("stream");
    var { StringDecoder } = __require("string_decoder");
    var kLast = Symbol("last");
    var kDecoder = Symbol("decoder");
    function transform(chunk, enc, cb) {
      let list;
      if (this.overflow) {
        const buf = this[kDecoder].write(chunk);
        list = buf.split(this.matcher);
        if (list.length === 1) return cb();
        list.shift();
        this.overflow = false;
      } else {
        this[kLast] += this[kDecoder].write(chunk);
        list = this[kLast].split(this.matcher);
      }
      this[kLast] = list.pop();
      for (let i = 0; i < list.length; i++) {
        try {
          push(this, this.mapper(list[i]));
        } catch (error) {
          return cb(error);
        }
      }
      this.overflow = this[kLast].length > this.maxLength;
      if (this.overflow && !this.skipOverflow) {
        cb(new Error("maximum buffer reached"));
        return;
      }
      cb();
    }
    function flush(cb) {
      this[kLast] += this[kDecoder].end();
      if (this[kLast]) {
        try {
          push(this, this.mapper(this[kLast]));
        } catch (error) {
          return cb(error);
        }
      }
      cb();
    }
    function push(self, val) {
      if (val !== void 0) {
        self.push(val);
      }
    }
    function noop(incoming) {
      return incoming;
    }
    function split(matcher, mapper, options) {
      matcher = matcher || /\r?\n/;
      mapper = mapper || noop;
      options = options || {};
      switch (arguments.length) {
        case 1:
          if (typeof matcher === "function") {
            mapper = matcher;
            matcher = /\r?\n/;
          } else if (typeof matcher === "object" && !(matcher instanceof RegExp) && !matcher[Symbol.split]) {
            options = matcher;
            matcher = /\r?\n/;
          }
          break;
        case 2:
          if (typeof matcher === "function") {
            options = mapper;
            mapper = matcher;
            matcher = /\r?\n/;
          } else if (typeof mapper === "object") {
            options = mapper;
            mapper = noop;
          }
      }
      options = Object.assign({}, options);
      options.autoDestroy = true;
      options.transform = transform;
      options.flush = flush;
      options.readableObjectMode = true;
      const stream = new Transform(options);
      stream[kLast] = "";
      stream[kDecoder] = new StringDecoder("utf8");
      stream.matcher = matcher;
      stream.mapper = mapper;
      stream.maxLength = options.maxLength;
      stream.skipOverflow = options.skipOverflow || false;
      stream.overflow = false;
      stream._destroy = function(err, cb) {
        this._writableState.errorEmitted = false;
        cb(err);
      };
      return stream;
    }
    module.exports = split;
  }
});

// node_modules/pgpass/lib/helper.js
var require_helper = __commonJS({
  "node_modules/pgpass/lib/helper.js"(exports, module) {
    "use strict";
    var path = __require("path");
    var Stream = __require("stream").Stream;
    var split = require_split2();
    var util = __require("util");
    var defaultPort = 5432;
    var isWin = process.platform === "win32";
    var warnStream = process.stderr;
    var S_IRWXG = 56;
    var S_IRWXO = 7;
    var S_IFMT = 61440;
    var S_IFREG = 32768;
    function isRegFile(mode) {
      return (mode & S_IFMT) == S_IFREG;
    }
    var fieldNames = ["host", "port", "database", "user", "password"];
    var nrOfFields = fieldNames.length;
    var passKey = fieldNames[nrOfFields - 1];
    function warn() {
      var isWritable = warnStream instanceof Stream && true === warnStream.writable;
      if (isWritable) {
        var args = Array.prototype.slice.call(arguments).concat("\n");
        warnStream.write(util.format.apply(util, args));
      }
    }
    Object.defineProperty(module.exports, "isWin", {
      get: function() {
        return isWin;
      },
      set: function(val) {
        isWin = val;
      }
    });
    module.exports.warnTo = function(stream) {
      var old = warnStream;
      warnStream = stream;
      return old;
    };
    module.exports.getFileName = function(rawEnv) {
      var env = rawEnv || process.env;
      var file = env.PGPASSFILE || (isWin ? path.join(env.APPDATA || "./", "postgresql", "pgpass.conf") : path.join(env.HOME || "./", ".pgpass"));
      return file;
    };
    module.exports.usePgPass = function(stats, fname) {
      if (Object.prototype.hasOwnProperty.call(process.env, "PGPASSWORD")) {
        return false;
      }
      if (isWin) {
        return true;
      }
      fname = fname || "<unkn>";
      if (!isRegFile(stats.mode)) {
        warn('WARNING: password file "%s" is not a plain file', fname);
        return false;
      }
      if (stats.mode & (S_IRWXG | S_IRWXO)) {
        warn('WARNING: password file "%s" has group or world access; permissions should be u=rw (0600) or less', fname);
        return false;
      }
      return true;
    };
    var matcher = module.exports.match = function(connInfo, entry) {
      return fieldNames.slice(0, -1).reduce(function(prev, field, idx) {
        if (idx == 1) {
          if (Number(connInfo[field] || defaultPort) === Number(entry[field])) {
            return prev && true;
          }
        }
        return prev && (entry[field] === "*" || entry[field] === connInfo[field]);
      }, true);
    };
    module.exports.getPassword = function(connInfo, stream, cb) {
      var pass;
      var lineStream = stream.pipe(split());
      function onLine(line) {
        var entry = parseLine(line);
        if (entry && isValidEntry(entry) && matcher(connInfo, entry)) {
          pass = entry[passKey];
          lineStream.end();
        }
      }
      var onEnd = function() {
        stream.destroy();
        cb(pass);
      };
      var onErr = function(err) {
        stream.destroy();
        warn("WARNING: error on reading file: %s", err);
        cb(void 0);
      };
      stream.on("error", onErr);
      lineStream.on("data", onLine).on("end", onEnd).on("error", onErr);
    };
    var parseLine = module.exports.parseLine = function(line) {
      if (line.length < 11 || line.match(/^\s+#/)) {
        return null;
      }
      var curChar = "";
      var prevChar = "";
      var fieldIdx = 0;
      var startIdx = 0;
      var endIdx = 0;
      var obj = {};
      var isLastField = false;
      var addToObj = function(idx, i0, i1) {
        var field = line.substring(i0, i1);
        if (!Object.hasOwnProperty.call(process.env, "PGPASS_NO_DEESCAPE")) {
          field = field.replace(/\\([:\\])/g, "$1");
        }
        obj[fieldNames[idx]] = field;
      };
      for (var i = 0; i < line.length - 1; i += 1) {
        curChar = line.charAt(i + 1);
        prevChar = line.charAt(i);
        isLastField = fieldIdx == nrOfFields - 1;
        if (isLastField) {
          addToObj(fieldIdx, startIdx);
          break;
        }
        if (i >= 0 && curChar == ":" && prevChar !== "\\") {
          addToObj(fieldIdx, startIdx, i + 1);
          startIdx = i + 2;
          fieldIdx += 1;
        }
      }
      obj = Object.keys(obj).length === nrOfFields ? obj : null;
      return obj;
    };
    var isValidEntry = module.exports.isValidEntry = function(entry) {
      var rules = {
        // host
        0: function(x) {
          return x.length > 0;
        },
        // port
        1: function(x) {
          if (x === "*") {
            return true;
          }
          x = Number(x);
          return isFinite(x) && x > 0 && x < 9007199254740992 && Math.floor(x) === x;
        },
        // database
        2: function(x) {
          return x.length > 0;
        },
        // username
        3: function(x) {
          return x.length > 0;
        },
        // password
        4: function(x) {
          return x.length > 0;
        }
      };
      for (var idx = 0; idx < fieldNames.length; idx += 1) {
        var rule = rules[idx];
        var value = entry[fieldNames[idx]] || "";
        var res = rule(value);
        if (!res) {
          return false;
        }
      }
      return true;
    };
  }
});

// node_modules/pgpass/lib/index.js
var require_lib = __commonJS({
  "node_modules/pgpass/lib/index.js"(exports, module) {
    "use strict";
    var path = __require("path");
    var fs = __require("fs");
    var helper = require_helper();
    module.exports = function(connInfo, cb) {
      var file = helper.getFileName();
      fs.stat(file, function(err, stat) {
        if (err || !helper.usePgPass(stat, file)) {
          return cb(void 0);
        }
        var st = fs.createReadStream(file);
        helper.getPassword(connInfo, st, cb);
      });
    };
    module.exports.warnTo = helper.warnTo;
  }
});

// node_modules/pg/lib/client.js
var require_client = __commonJS({
  "node_modules/pg/lib/client.js"(exports, module) {
    var EventEmitter = __require("events").EventEmitter;
    var utils = require_utils();
    var nodeUtils = __require("util");
    var sasl = require_sasl();
    var TypeOverrides2 = require_type_overrides();
    var ConnectionParameters = require_connection_parameters();
    var Query2 = require_query();
    var defaults2 = require_defaults();
    var Connection2 = require_connection();
    var crypto3 = require_utils2();
    var activeQueryDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Client.activeQuery is deprecated and will be removed in pg@9.0"
    );
    var queryQueueDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Client.queryQueue is deprecated and will be removed in pg@9.0."
    );
    var pgPassDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "pgpass support is deprecated and will be removed in pg@9.0. You can provide an async function as the password property to the Client/Pool constructor that returns a password instead. Within this function you can call the pgpass module in your own code."
    );
    var byoPromiseDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Passing a custom Promise implementation to the Client/Pool constructor is deprecated and will be removed in pg@9.0."
    );
    var queryQueueLengthDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0. Use async/await or an external async flow control mechanism instead."
    );
    function coerceNumberOrDefault(value, defaultValue) {
      if (typeof value === "number") {
        return Number.isFinite(value) ? value : defaultValue;
      }
      if (typeof value === "string" && value.trim() !== "") {
        const n = Number(value);
        return Number.isFinite(n) ? n : defaultValue;
      }
      return defaultValue;
    }
    var Client2 = class extends EventEmitter {
      constructor(config2) {
        super();
        this.connectionParameters = new ConnectionParameters(config2);
        this.user = this.connectionParameters.user;
        this.database = this.connectionParameters.database;
        this.port = this.connectionParameters.port;
        this.host = this.connectionParameters.host;
        Object.defineProperty(this, "password", {
          configurable: true,
          enumerable: false,
          writable: true,
          value: this.connectionParameters.password
        });
        this.replication = this.connectionParameters.replication;
        const c = config2 || {};
        if (c.Promise) {
          byoPromiseDeprecationNotice();
        }
        this._Promise = c.Promise || global.Promise;
        this._types = new TypeOverrides2(c.types);
        this._ending = false;
        this._ended = false;
        this._connecting = false;
        this._connected = false;
        this._connectionError = false;
        this._queryable = true;
        this._activeQuery = null;
        this._txStatus = null;
        this.enableChannelBinding = Boolean(c.enableChannelBinding);
        this.scramMaxIterations = coerceNumberOrDefault(c.scramMaxIterations, sasl.DEFAULT_MAX_SCRAM_ITERATIONS);
        this.connection = c.connection || new Connection2({
          stream: c.stream,
          ssl: this.connectionParameters.ssl,
          sslNegotiation: this.connectionParameters.sslnegotiation,
          keepAlive: c.keepAlive || false,
          keepAliveInitialDelayMillis: c.keepAliveInitialDelayMillis || 0,
          encoding: this.connectionParameters.client_encoding || "utf8"
        });
        this._queryQueue = [];
        this._sentQueryQueue = [];
        this.pipeline = Boolean(c.pipeline);
        this.binary = c.binary || defaults2.binary;
        this.processID = null;
        this.secretKey = null;
        this.ssl = this.connectionParameters.ssl || false;
        this.sslNegotiation = this.connectionParameters.sslnegotiation || "postgres";
        if (this.ssl && this.ssl.key) {
          Object.defineProperty(this.ssl, "key", {
            enumerable: false
          });
        }
        this._connectionTimeoutMillis = c.connectionTimeoutMillis || 0;
      }
      get activeQuery() {
        activeQueryDeprecationNotice();
        return this._activeQuery;
      }
      set activeQuery(val) {
        activeQueryDeprecationNotice();
        this._activeQuery = val;
      }
      _getActiveQuery() {
        return this._activeQuery;
      }
      _errorAllQueries(err) {
        const enqueueError = (query) => {
          process.nextTick(() => {
            query.handleError(err, this.connection);
          });
        };
        const activeQuery = this._getActiveQuery();
        if (activeQuery) {
          enqueueError(activeQuery);
          this._activeQuery = null;
        }
        this._sentQueryQueue.forEach(enqueueError);
        this._sentQueryQueue.length = 0;
        this._queryQueue.forEach(enqueueError);
        this._queryQueue.length = 0;
      }
      _connect(callback) {
        const self = this;
        const con = this.connection;
        this._connectionCallback = callback;
        if (this._connecting || this._connected) {
          const err = new Error("Client has already been connected. You cannot reuse a client.");
          process.nextTick(() => {
            callback(err);
          });
          return;
        }
        this._connecting = true;
        if (this._connectionTimeoutMillis > 0) {
          this.connectionTimeoutHandle = setTimeout(() => {
            con._ending = true;
            con.stream.destroy(new Error("timeout expired"));
          }, this._connectionTimeoutMillis);
          if (this.connectionTimeoutHandle.unref) {
            this.connectionTimeoutHandle.unref();
          }
        }
        if (this.host && this.host.indexOf("/") === 0) {
          con.connect(this.host + "/.s.PGSQL." + this.port);
        } else {
          con.connect(this.port, this.host);
        }
        con.on("connect", function() {
          if (self.ssl) {
            if (self.sslNegotiation !== "direct") {
              con.requestSsl();
            }
          } else {
            con.startup(self.getStartupConf());
          }
        });
        con.on("sslconnect", function() {
          con.startup(self.getStartupConf());
        });
        this._attachListeners(con);
        con.once("end", () => {
          const error = this._ending ? new Error("Connection terminated") : new Error("Connection terminated unexpectedly");
          clearTimeout(this.connectionTimeoutHandle);
          this._errorAllQueries(error);
          this._ended = true;
          if (!this._ending) {
            if (this._connecting && !this._connectionError) {
              if (this._connectionCallback) {
                this._connectionCallback(error);
              } else {
                this._handleErrorEvent(error);
              }
            } else if (!this._connectionError) {
              this._handleErrorEvent(error);
            }
          }
          process.nextTick(() => {
            this.emit("end");
          });
        });
      }
      connect(callback) {
        if (callback) {
          this._connect(callback);
          return;
        }
        return new this._Promise((resolve, reject) => {
          this._connect((error) => {
            if (error) {
              reject(error);
            } else {
              resolve(this);
            }
          });
        });
      }
      _attachListeners(con) {
        con.on("authenticationCleartextPassword", this._handleAuthCleartextPassword.bind(this));
        con.on("authenticationMD5Password", this._handleAuthMD5Password.bind(this));
        con.on("authenticationSASL", this._handleAuthSASL.bind(this));
        con.on("authenticationSASLContinue", this._handleAuthSASLContinue.bind(this));
        con.on("authenticationSASLFinal", this._handleAuthSASLFinal.bind(this));
        con.on("backendKeyData", this._handleBackendKeyData.bind(this));
        con.on("error", this._handleErrorEvent.bind(this));
        con.on("errorMessage", this._handleErrorMessage.bind(this));
        con.on("readyForQuery", this._handleReadyForQuery.bind(this));
        con.on("notice", this._handleNotice.bind(this));
        con.on("rowDescription", this._handleRowDescription.bind(this));
        con.on("dataRow", this._handleDataRow.bind(this));
        con.on("portalSuspended", this._handlePortalSuspended.bind(this));
        con.on("emptyQuery", this._handleEmptyQuery.bind(this));
        con.on("commandComplete", this._handleCommandComplete.bind(this));
        con.on("parseComplete", this._handleParseComplete.bind(this));
        con.on("copyInResponse", this._handleCopyInResponse.bind(this));
        con.on("copyData", this._handleCopyData.bind(this));
        con.on("notification", this._handleNotification.bind(this));
      }
      _getPassword(cb) {
        const con = this.connection;
        if (typeof this.password === "function") {
          this._Promise.resolve().then(() => this.password(this.connectionParameters)).then((pass) => {
            if (pass !== void 0) {
              if (typeof pass !== "string") {
                con.emit("error", new TypeError("Password must be a string"));
                return;
              }
              this.connectionParameters.password = this.password = pass;
            } else {
              this.connectionParameters.password = this.password = null;
            }
            cb();
          }).catch((err) => {
            con.emit("error", err);
          });
        } else if (this.password !== null) {
          cb();
        } else {
          try {
            const pgPass = require_lib();
            pgPass(this.connectionParameters, (pass) => {
              if (void 0 !== pass) {
                pgPassDeprecationNotice();
                this.connectionParameters.password = this.password = pass;
              }
              cb();
            });
          } catch (e) {
            this.emit("error", e);
          }
        }
      }
      _handleAuthCleartextPassword(msg) {
        this._getPassword(() => {
          this.connection.password(this.password);
        });
      }
      _handleAuthMD5Password(msg) {
        this._getPassword(async () => {
          try {
            const hashedPassword = await crypto3.postgresMd5PasswordHash(this.user, this.password, msg.salt);
            this.connection.password(hashedPassword);
          } catch (e) {
            this.emit("error", e);
          }
        });
      }
      _handleAuthSASL(msg) {
        this._getPassword(() => {
          try {
            this.saslSession = sasl.startSession(
              msg.mechanisms,
              this.enableChannelBinding && this.connection.stream,
              this.scramMaxIterations
            );
            this.connection.sendSASLInitialResponseMessage(this.saslSession.mechanism, this.saslSession.response);
          } catch (err) {
            this.connection.emit("error", err);
          }
        });
      }
      async _handleAuthSASLContinue(msg) {
        try {
          await sasl.continueSession(
            this.saslSession,
            this.password,
            msg.data,
            this.enableChannelBinding && this.connection.stream
          );
          this.connection.sendSCRAMClientFinalMessage(this.saslSession.response);
        } catch (err) {
          this.connection.emit("error", err);
        }
      }
      _handleAuthSASLFinal(msg) {
        try {
          sasl.finalizeSession(this.saslSession, msg.data);
          this.saslSession = null;
        } catch (err) {
          this.connection.emit("error", err);
        }
      }
      _handleBackendKeyData(msg) {
        this.processID = msg.processID;
        this.secretKey = msg.secretKey;
      }
      _handleReadyForQuery(msg) {
        if (this._connecting) {
          this._connecting = false;
          this._connected = true;
          clearTimeout(this.connectionTimeoutHandle);
          if (this._connectionCallback) {
            this._connectionCallback(null, this);
            this._connectionCallback = null;
          }
          this.emit("connect");
        }
        const activeQuery = this._getActiveQuery();
        this._activeQuery = null;
        this._txStatus = msg?.status ?? null;
        this.readyForQuery = true;
        if (activeQuery) {
          activeQuery.handleReadyForQuery(this.connection);
        }
        this._pulseQueryQueue();
      }
      // if we receive an error event or error message
      // during the connection process we handle it here
      _handleErrorWhileConnecting(err) {
        if (this._connectionError) {
          return;
        }
        this._connectionError = true;
        clearTimeout(this.connectionTimeoutHandle);
        if (this._connectionCallback) {
          return this._connectionCallback(err);
        }
        this.emit("error", err);
      }
      // if we're connected and we receive an error event from the connection
      // this means the socket is dead - do a hard abort of all queries and emit
      // the socket error on the client as well
      _handleErrorEvent(err) {
        if (this._connecting) {
          return this._handleErrorWhileConnecting(err);
        }
        this._queryable = false;
        this._errorAllQueries(err);
        this.emit("error", err);
      }
      // handle error messages from the postgres backend
      _handleErrorMessage(msg) {
        if (this._connecting) {
          return this._handleErrorWhileConnecting(msg);
        }
        const activeQuery = this._getActiveQuery();
        if (!activeQuery) {
          this._handleErrorEvent(msg);
          return;
        }
        this._activeQuery = null;
        if (activeQuery.name) {
          delete this.connection.submittedNamedStatements[activeQuery.name];
        }
        activeQuery.handleError(msg, this.connection);
      }
      _handleRowDescription(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected rowDescription message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleRowDescription(msg);
      }
      _handleDataRow(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected dataRow message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleDataRow(msg);
      }
      _handlePortalSuspended(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected portalSuspended message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handlePortalSuspended(this.connection);
      }
      _handleEmptyQuery(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected emptyQuery message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleEmptyQuery(this.connection);
      }
      _handleCommandComplete(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected commandComplete message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleCommandComplete(msg, this.connection);
      }
      _handleParseComplete() {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected parseComplete message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        if (activeQuery.name) {
          this.connection.parsedStatements[activeQuery.name] = activeQuery.text;
          delete this.connection.submittedNamedStatements[activeQuery.name];
        }
      }
      _handleCopyInResponse(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected copyInResponse message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleCopyInResponse(this.connection);
      }
      _handleCopyData(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected copyData message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleCopyData(msg, this.connection);
      }
      _handleNotification(msg) {
        this.emit("notification", msg);
      }
      _handleNotice(msg) {
        this.emit("notice", msg);
      }
      getStartupConf() {
        const params = this.connectionParameters;
        const data = {
          user: params.user,
          database: params.database
        };
        const appName = params.application_name || params.fallback_application_name;
        if (appName) {
          data.application_name = appName;
        }
        if (params.replication) {
          data.replication = "" + params.replication;
        }
        if (params.statement_timeout) {
          data.statement_timeout = String(parseInt(params.statement_timeout, 10));
        }
        if (params.lock_timeout) {
          data.lock_timeout = String(parseInt(params.lock_timeout, 10));
        }
        if (params.idle_in_transaction_session_timeout) {
          data.idle_in_transaction_session_timeout = String(parseInt(params.idle_in_transaction_session_timeout, 10));
        }
        if (params.options) {
          data.options = params.options;
        }
        return data;
      }
      cancel(client, query) {
        if (client.activeQuery === query) {
          const con = this.connection;
          if (this.host && this.host.indexOf("/") === 0) {
            con.connect(this.host + "/.s.PGSQL." + this.port);
          } else {
            con.connect(this.port, this.host);
          }
          con.on("connect", function() {
            con.cancel(client.processID, client.secretKey);
          });
        } else if (client._queryQueue.indexOf(query) !== -1) {
          client._queryQueue.splice(client._queryQueue.indexOf(query), 1);
        } else if (client._sentQueryQueue.indexOf(query) !== -1) {
          query.callback = () => {
          };
        }
      }
      setTypeParser(oid, format, parseFn) {
        return this._types.setTypeParser(oid, format, parseFn);
      }
      getTypeParser(oid, format) {
        return this._types.getTypeParser(oid, format);
      }
      // escapeIdentifier and escapeLiteral moved to utility functions & exported
      // on PG
      // re-exported here for backwards compatibility
      escapeIdentifier(str) {
        return utils.escapeIdentifier(str);
      }
      escapeLiteral(str) {
        return utils.escapeLiteral(str);
      }
      _pulseQueryQueue() {
        if (this.pipeline) {
          this._pulsePipelinedQueryQueue();
          return;
        }
        if (this.readyForQuery === true) {
          this._activeQuery = this._queryQueue.shift();
          const activeQuery = this._getActiveQuery();
          if (activeQuery) {
            this.readyForQuery = false;
            this.hasExecuted = true;
            const queryError = activeQuery.submit(this.connection);
            if (queryError) {
              process.nextTick(() => {
                activeQuery.handleError(queryError, this.connection);
                this.readyForQuery = true;
                this._pulseQueryQueue();
              });
            }
          } else if (this.hasExecuted) {
            this._activeQuery = null;
            this.emit("drain");
          }
        }
      }
      _pulsePipelinedQueryQueue() {
        if (!this._connected || !this._queryable) {
          return;
        }
        while (this._queryQueue.length > 0) {
          const query = this._queryQueue.shift();
          this.hasExecuted = true;
          const queryError = query.submit(this.connection);
          if (queryError) {
            process.nextTick(() => {
              query.handleError(queryError, this.connection);
            });
            continue;
          }
          this._sentQueryQueue.push(query);
        }
        if (this.readyForQuery && !this._activeQuery && this._sentQueryQueue.length > 0) {
          this._activeQuery = this._sentQueryQueue.shift();
          this.readyForQuery = false;
        }
        if (!this._activeQuery && this._sentQueryQueue.length === 0 && this._queryQueue.length === 0 && this.hasExecuted) {
          this.emit("drain");
        }
      }
      query(config2, values, callback) {
        let query;
        let result;
        if (config2 == null) {
          throw new TypeError("Client was passed a null or undefined query");
        }
        if (typeof config2.submit === "function") {
          result = query = config2;
          if (!query.callback) {
            if (typeof values === "function") {
              query.callback = values;
            } else if (callback) {
              query.callback = callback;
            }
          }
        } else {
          query = new Query2(config2, values, callback);
          if (!query.callback) {
            result = new this._Promise((resolve, reject) => {
              query.callback = (err, res) => err ? reject(err) : resolve(res);
            }).catch((err) => {
              Error.captureStackTrace(err);
              throw err;
            });
          } else if (typeof query.callback !== "function") {
            throw new TypeError("callback is not a function");
          }
        }
        const readTimeout = config2.query_timeout || this.connectionParameters.query_timeout;
        if (readTimeout) {
          const queryCallback = query.callback || (() => {
          });
          const readTimeoutTimer = setTimeout(() => {
            const error = new Error("Query read timeout");
            process.nextTick(() => {
              query.handleError(error, this.connection);
            });
            queryCallback(error);
            query.callback = () => {
            };
            const index = this._queryQueue.indexOf(query);
            if (index > -1) {
              this._queryQueue.splice(index, 1);
            } else if (this.pipeline) {
              this.connection.stream.destroy();
              return;
            }
            this._pulseQueryQueue();
          }, readTimeout);
          query.callback = (err, res) => {
            clearTimeout(readTimeoutTimer);
            queryCallback(err, res);
          };
        }
        if (this.binary && !query.binary) {
          query.binary = true;
        }
        if (query._result && !query._result._types) {
          query._result._types = this._types;
        }
        if (this.pipeline) {
          const portalQuery = typeof config2.submit === "function" && !(query instanceof Query2) ? "Custom query classes such as pg-cursor and pg-query-stream are" : query.rows ? "The `rows` option is" : null;
          if (portalQuery) {
            process.nextTick(() => {
              query.handleError(new Error(`${portalQuery} not supported in pipeline mode`), this.connection);
            });
            return result;
          }
        }
        if (!this._queryable) {
          process.nextTick(() => {
            query.handleError(new Error("Client has encountered a connection error and is not queryable"), this.connection);
          });
          return result;
        }
        if (this._ending) {
          process.nextTick(() => {
            query.handleError(new Error("Client was closed and is not queryable"), this.connection);
          });
          return result;
        }
        if (this._queryQueue.length > 0 && !this.pipeline) {
          queryQueueLengthDeprecationNotice();
        }
        this._queryQueue.push(query);
        this._pulseQueryQueue();
        return result;
      }
      ref() {
        this.connection.ref();
      }
      unref() {
        this.connection.unref();
      }
      getTransactionStatus() {
        return this._txStatus;
      }
      end(cb) {
        this._ending = true;
        if (!this.connection._connecting || this._ended) {
          if (cb) {
            cb();
            return;
          } else {
            return this._Promise.resolve();
          }
        }
        if (!this._queryable) {
          this.connection.stream.destroy();
        } else if (this.pipeline && (this._getActiveQuery() || this._sentQueryQueue.length > 0 || this._queryQueue.length > 0)) {
          this.once("drain", () => this.connection.end());
        } else if (this._getActiveQuery()) {
          this.connection.stream.destroy();
        } else {
          this.connection.end();
        }
        if (cb) {
          this.connection.once("end", cb);
        } else {
          return new this._Promise((resolve) => {
            this.connection.once("end", resolve);
          });
        }
      }
      get queryQueue() {
        queryQueueDeprecationNotice();
        return this._queryQueue;
      }
    };
    Client2.Query = Query2;
    module.exports = Client2;
  }
});

// node_modules/pg-pool/index.js
var require_pg_pool = __commonJS({
  "node_modules/pg-pool/index.js"(exports, module) {
    "use strict";
    var EventEmitter = __require("events").EventEmitter;
    var NOOP = function() {
    };
    var removeWhere = (list, predicate) => {
      const i = list.findIndex(predicate);
      return i === -1 ? void 0 : list.splice(i, 1)[0];
    };
    var IdleItem = class {
      constructor(client, idleListener, timeoutId) {
        this.client = client;
        this.idleListener = idleListener;
        this.timeoutId = timeoutId;
      }
    };
    var PendingItem = class {
      constructor(callback) {
        this.callback = callback;
      }
    };
    function throwOnDoubleRelease() {
      throw new Error("Release called on client which has already been released to the pool.");
    }
    function promisify2(Promise2, callback) {
      if (callback) {
        return { callback, result: void 0 };
      }
      let rej;
      let res;
      const cb = function(err, client) {
        err ? rej(err) : res(client);
      };
      const result = new Promise2(function(resolve, reject) {
        res = resolve;
        rej = reject;
      }).catch((err) => {
        Error.captureStackTrace(err);
        throw err;
      });
      return { callback: cb, result };
    }
    function makeIdleListener(pool2, client) {
      return function idleListener(err) {
        err.client = client;
        client.removeListener("error", idleListener);
        client.on("error", () => {
          pool2.log("additional client error after disconnection due to error", err);
        });
        pool2._remove(client);
        pool2.emit("error", err, client);
      };
    }
    var Pool2 = class extends EventEmitter {
      constructor(options, Client2) {
        super();
        this.options = Object.assign({}, options);
        if (options != null && "password" in options) {
          Object.defineProperty(this.options, "password", {
            configurable: true,
            enumerable: false,
            writable: true,
            value: options.password
          });
        }
        if (options != null && options.ssl && options.ssl.key) {
          Object.defineProperty(this.options.ssl, "key", {
            enumerable: false
          });
        }
        this.options.max = this.options.max || this.options.poolSize || 10;
        this.options.min = this.options.min || 0;
        this.options.maxUses = this.options.maxUses || Infinity;
        this.options.allowExitOnIdle = this.options.allowExitOnIdle || false;
        this.options.maxLifetimeSeconds = this.options.maxLifetimeSeconds || 0;
        this.log = this.options.log || function() {
        };
        this.Client = this.options.Client || Client2 || require_lib2().Client;
        this.Promise = this.options.Promise || global.Promise;
        if (typeof this.options.idleTimeoutMillis === "undefined") {
          this.options.idleTimeoutMillis = 1e4;
        }
        this._clients = [];
        this._idle = [];
        this._expired = /* @__PURE__ */ new WeakSet();
        this._pendingQueue = [];
        this._endCallback = void 0;
        this.ending = false;
        this.ended = false;
      }
      _promiseTry(f) {
        const Promise2 = this.Promise;
        if (typeof Promise2.try === "function") {
          return Promise2.try(f);
        }
        return new Promise2((resolve) => resolve(f()));
      }
      _isFull() {
        return this._clients.length >= this.options.max;
      }
      _isAboveMin() {
        return this._clients.length > this.options.min;
      }
      _pulseQueue() {
        this.log("pulse queue");
        if (this.ended) {
          this.log("pulse queue ended");
          return;
        }
        if (this.ending) {
          this.log("pulse queue on ending");
          if (this._idle.length) {
            this._idle.slice().map((item) => {
              this._remove(item.client);
            });
          }
          if (!this._clients.length) {
            this.ended = true;
            this._endCallback();
          }
          return;
        }
        if (!this._pendingQueue.length) {
          this.log("no queued requests");
          return;
        }
        if (!this._idle.length && this._isFull()) {
          return;
        }
        const pendingItem = this._pendingQueue.shift();
        if (this._idle.length) {
          const idleItem = this._idle.pop();
          clearTimeout(idleItem.timeoutId);
          const client = idleItem.client;
          client.ref && client.ref();
          const idleListener = idleItem.idleListener;
          return this._acquireClient(client, pendingItem, idleListener, false);
        }
        if (!this._isFull()) {
          return this.newClient(pendingItem);
        }
        throw new Error("unexpected condition");
      }
      _remove(client, callback) {
        const removed = removeWhere(this._idle, (item) => item.client === client);
        if (removed !== void 0) {
          clearTimeout(removed.timeoutId);
        }
        this._clients = this._clients.filter((c) => c !== client);
        const context = this;
        client.end(() => {
          context.emit("remove", client);
          if (typeof callback === "function") {
            callback();
          }
        });
      }
      connect(cb) {
        if (this.ending) {
          const err = new Error("Cannot use a pool after calling end on the pool");
          return cb ? cb(err) : this.Promise.reject(err);
        }
        const response = promisify2(this.Promise, cb);
        const result = response.result;
        if (this._isFull() || this._idle.length) {
          if (this._idle.length) {
            process.nextTick(() => this._pulseQueue());
          }
          if (!this.options.connectionTimeoutMillis) {
            this._pendingQueue.push(new PendingItem(response.callback));
            return result;
          }
          const queueCallback = (err, res, done) => {
            clearTimeout(tid);
            response.callback(err, res, done);
          };
          const pendingItem = new PendingItem(queueCallback);
          const tid = setTimeout(() => {
            removeWhere(this._pendingQueue, (i) => i.callback === queueCallback);
            pendingItem.timedOut = true;
            response.callback(new Error("timeout exceeded when trying to connect"));
          }, this.options.connectionTimeoutMillis);
          if (tid.unref) {
            tid.unref();
          }
          this._pendingQueue.push(pendingItem);
          return result;
        }
        this.newClient(new PendingItem(response.callback));
        return result;
      }
      newClient(pendingItem) {
        const client = new this.Client(this.options);
        this._clients.push(client);
        const idleListener = makeIdleListener(this, client);
        this.log("checking client timeout");
        let tid;
        let timeoutHit = false;
        if (this.options.connectionTimeoutMillis) {
          tid = setTimeout(() => {
            if (client.connection) {
              this.log("ending client due to timeout");
              timeoutHit = true;
              client.connection.stream.destroy();
            } else if (!client.isConnected()) {
              this.log("ending client due to timeout");
              timeoutHit = true;
              client.end();
            }
          }, this.options.connectionTimeoutMillis);
        }
        this.log("connecting new client");
        client.connect((err) => {
          if (tid) {
            clearTimeout(tid);
          }
          client.on("error", idleListener);
          if (err) {
            this.log("client failed to connect", err);
            this._clients = this._clients.filter((c) => c !== client);
            if (timeoutHit) {
              err = new Error("Connection terminated due to connection timeout", { cause: err });
            }
            this._pulseQueue();
            if (!pendingItem.timedOut) {
              pendingItem.callback(err, void 0, NOOP);
            }
          } else {
            this.log("new client connected");
            if (this.options.onConnect) {
              this._promiseTry(() => this.options.onConnect(client)).then(
                () => {
                  this._afterConnect(client, pendingItem, idleListener);
                },
                (hookErr) => {
                  this._clients = this._clients.filter((c) => c !== client);
                  client.end(() => {
                    this._pulseQueue();
                    if (!pendingItem.timedOut) {
                      pendingItem.callback(hookErr, void 0, NOOP);
                    }
                  });
                }
              );
              return;
            }
            return this._afterConnect(client, pendingItem, idleListener);
          }
        });
      }
      _afterConnect(client, pendingItem, idleListener) {
        if (this.options.maxLifetimeSeconds !== 0) {
          const maxLifetimeTimeout = setTimeout(() => {
            this.log("ending client due to expired lifetime");
            this._expired.add(client);
            const idleIndex = this._idle.findIndex((idleItem) => idleItem.client === client);
            if (idleIndex !== -1) {
              this._acquireClient(
                client,
                new PendingItem((err, client2, clientRelease) => clientRelease()),
                idleListener,
                false
              );
            }
          }, this.options.maxLifetimeSeconds * 1e3);
          maxLifetimeTimeout.unref();
          client.once("end", () => clearTimeout(maxLifetimeTimeout));
        }
        return this._acquireClient(client, pendingItem, idleListener, true);
      }
      // acquire a client for a pending work item
      _acquireClient(client, pendingItem, idleListener, isNew) {
        if (isNew) {
          this.emit("connect", client);
        }
        this.emit("acquire", client);
        client.release = this._releaseOnce(client, idleListener);
        client.removeListener("error", idleListener);
        if (!pendingItem.timedOut) {
          if (isNew && this.options.verify) {
            this.options.verify(client, (err) => {
              if (err) {
                client.release(err);
                return pendingItem.callback(err, void 0, NOOP);
              }
              pendingItem.callback(void 0, client, client.release);
            });
          } else {
            pendingItem.callback(void 0, client, client.release);
          }
        } else {
          if (isNew && this.options.verify) {
            this.options.verify(client, client.release);
          } else {
            client.release();
          }
        }
      }
      // returns a function that wraps _release and throws if called more than once
      _releaseOnce(client, idleListener) {
        let released = false;
        return (err) => {
          if (released) {
            throwOnDoubleRelease();
          }
          released = true;
          this._release(client, idleListener, err);
        };
      }
      // release a client back to the poll, include an error
      // to remove it from the pool
      _release(client, idleListener, err) {
        client.on("error", idleListener);
        client._poolUseCount = (client._poolUseCount || 0) + 1;
        this.emit("release", err, client);
        if (err || this.ending || !client._queryable || client._ending || client._poolUseCount >= this.options.maxUses) {
          if (client._poolUseCount >= this.options.maxUses) {
            this.log("remove expended client");
          }
          return this._remove(client, this._pulseQueue.bind(this));
        }
        const isExpired = this._expired.has(client);
        if (isExpired) {
          this.log("remove expired client");
          this._expired.delete(client);
          return this._remove(client, this._pulseQueue.bind(this));
        }
        let tid;
        if (this.options.idleTimeoutMillis && this._isAboveMin()) {
          tid = setTimeout(() => {
            if (this._isAboveMin()) {
              this.log("remove idle client");
              this._remove(client, this._pulseQueue.bind(this));
            }
          }, this.options.idleTimeoutMillis);
          if (this.options.allowExitOnIdle) {
            tid.unref();
          }
        }
        if (this.options.allowExitOnIdle) {
          client.unref();
        }
        this._idle.push(new IdleItem(client, idleListener, tid));
        this._pulseQueue();
      }
      query(text, values, cb) {
        if (typeof text === "function") {
          const response2 = promisify2(this.Promise, text);
          setImmediate(function() {
            return response2.callback(new Error("Passing a function as the first parameter to pool.query is not supported"));
          });
          return response2.result;
        }
        if (typeof values === "function") {
          cb = values;
          values = void 0;
        }
        const response = promisify2(this.Promise, cb);
        cb = response.callback;
        this.connect((err, client) => {
          if (err) {
            return cb(err);
          }
          let clientReleased = false;
          const onError = (err2) => {
            if (clientReleased) {
              return;
            }
            clientReleased = true;
            client.release(err2);
            cb(err2);
          };
          client.once("error", onError);
          this.log("dispatching query");
          try {
            client.query(text, values, (err2, res) => {
              this.log("query dispatched");
              client.removeListener("error", onError);
              if (clientReleased) {
                return;
              }
              clientReleased = true;
              client.release(err2);
              if (err2) {
                return cb(err2);
              }
              return cb(void 0, res);
            });
          } catch (err2) {
            client.release(err2);
            return cb(err2);
          }
        });
        return response.result;
      }
      end(cb) {
        this.log("ending");
        if (this.ending) {
          const err = new Error("Called end on pool more than once");
          return cb ? cb(err) : this.Promise.reject(err);
        }
        this.ending = true;
        const promised = promisify2(this.Promise, cb);
        this._endCallback = promised.callback;
        this._pulseQueue();
        return promised.result;
      }
      get waitingCount() {
        return this._pendingQueue.length;
      }
      get idleCount() {
        return this._idle.length;
      }
      get expiredCount() {
        return this._clients.reduce((acc, client) => acc + (this._expired.has(client) ? 1 : 0), 0);
      }
      get totalCount() {
        return this._clients.length;
      }
    };
    module.exports = Pool2;
  }
});

// node_modules/pg/lib/native/query.js
var require_query2 = __commonJS({
  "node_modules/pg/lib/native/query.js"(exports, module) {
    "use strict";
    var EventEmitter = __require("events").EventEmitter;
    var util = __require("util");
    var utils = require_utils();
    var NativeQuery = module.exports = function(config2, values, callback) {
      EventEmitter.call(this);
      config2 = utils.normalizeQueryConfig(config2, values, callback);
      this.text = config2.text;
      this.values = config2.values;
      this.name = config2.name;
      this.queryMode = config2.queryMode;
      this.callback = config2.callback;
      this.state = "new";
      this._arrayMode = config2.rowMode === "array";
      this._emitRowEvents = false;
      this.on(
        "newListener",
        function(event) {
          if (event === "row") this._emitRowEvents = true;
        }.bind(this)
      );
    };
    util.inherits(NativeQuery, EventEmitter);
    var errorFieldMap = {
      sqlState: "code",
      statementPosition: "position",
      messagePrimary: "message",
      messageDetail: "detail",
      messageHint: "hint",
      context: "where",
      schemaName: "schema",
      tableName: "table",
      columnName: "column",
      dataTypeName: "dataType",
      constraintName: "constraint",
      sourceFile: "file",
      sourceLine: "line",
      sourceFunction: "routine"
    };
    NativeQuery.prototype.handleError = function(err) {
      const fields = this.native && this.native.pq.resultErrorFields();
      if (fields) {
        for (const key in fields) {
          const normalizedFieldName = errorFieldMap[key] || key;
          err[normalizedFieldName] = fields[key];
        }
      }
      if (this.callback) {
        this.callback(err);
      } else {
        this.emit("error", err);
      }
      this.state = "error";
    };
    NativeQuery.prototype.then = function(onSuccess, onFailure) {
      return this._getPromise().then(onSuccess, onFailure);
    };
    NativeQuery.prototype.catch = function(callback) {
      return this._getPromise().catch(callback);
    };
    NativeQuery.prototype._getPromise = function() {
      if (this._promise) return this._promise;
      this._promise = new Promise(
        function(resolve, reject) {
          this._once("end", resolve);
          this._once("error", reject);
        }.bind(this)
      );
      return this._promise;
    };
    NativeQuery.prototype.submit = function(client) {
      this.state = "running";
      const self = this;
      this.native = client.native;
      client.native.arrayMode = this._arrayMode;
      let after = function(err, rows, results) {
        client.native.arrayMode = false;
        setImmediate(function() {
          self.emit("_done");
        });
        if (err) {
          return self.handleError(err);
        }
        if (self._emitRowEvents) {
          if (results.length > 1) {
            rows.forEach((rowOfRows, i) => {
              rowOfRows.forEach((row) => {
                self.emit("row", row, results[i]);
              });
            });
          } else {
            rows.forEach(function(row) {
              self.emit("row", row, results);
            });
          }
        }
        self.state = "end";
        self.emit("end", results);
        if (self.callback) {
          self.callback(null, results);
        }
      };
      if (process.domain) {
        after = process.domain.bind(after);
      }
      if (this.name) {
        if (this.name.length > 63) {
          console.error("Warning! Postgres only supports 63 characters for query names.");
          console.error("You supplied %s (%s)", this.name, this.name.length);
          console.error("This can cause conflicts and silent errors executing queries");
        }
        const values = (this.values || []).map(utils.prepareValue);
        if (client.namedQueries[this.name] !== void 0) {
          if (this.text && client.namedQueries[this.name] !== this.text) {
            const err = new Error(`Prepared statements must be unique - '${this.name}' was used for a different statement`);
            return after(err);
          }
          return client.native.execute(this.name, values, after);
        }
        return client.native.prepare(this.name, this.text, values.length, function(err) {
          if (err) return after(err);
          client.namedQueries[self.name] = self.text;
          return self.native.execute(self.name, values, after);
        });
      } else if (this.values) {
        if (!Array.isArray(this.values)) {
          const err = new Error("Query values must be an array");
          return after(err);
        }
        const vals = this.values.map(utils.prepareValue);
        client.native.query(this.text, vals, after);
      } else if (this.queryMode === "extended") {
        client.native.query(this.text, [], after);
      } else {
        client.native.query(this.text, after);
      }
    };
  }
});

// node_modules/pg/lib/native/client.js
var require_client2 = __commonJS({
  "node_modules/pg/lib/native/client.js"(exports, module) {
    var nodeUtils = __require("util");
    var Native;
    try {
      Native = __require("pg-native");
    } catch (e) {
      throw e;
    }
    var TypeOverrides2 = require_type_overrides();
    var EventEmitter = __require("events").EventEmitter;
    var util = __require("util");
    var ConnectionParameters = require_connection_parameters();
    var NativeQuery = require_query2();
    var queryQueueLengthDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0. Use async/await or an external async flow control mechanism instead."
    );
    var Client2 = module.exports = function(config2) {
      EventEmitter.call(this);
      config2 = config2 || {};
      this._Promise = config2.Promise || global.Promise;
      this._types = new TypeOverrides2(config2.types);
      this.native = new Native({
        types: this._types
      });
      this._queryQueue = [];
      this._ending = false;
      this._connecting = false;
      this._connected = false;
      this._queryable = true;
      this.pipeline = Boolean(config2.pipeline);
      this._pipelineInFlight = false;
      const cp = this.connectionParameters = new ConnectionParameters(config2);
      if (config2.nativeConnectionString) cp.nativeConnectionString = config2.nativeConnectionString;
      this.user = cp.user;
      Object.defineProperty(this, "password", {
        configurable: true,
        enumerable: false,
        writable: true,
        value: cp.password
      });
      this.database = cp.database;
      this.host = cp.host;
      this.port = cp.port;
      this.namedQueries = {};
    };
    Client2.Query = NativeQuery;
    util.inherits(Client2, EventEmitter);
    Client2.prototype._errorAllQueries = function(err) {
      const enqueueError = (query) => {
        process.nextTick(() => {
          query.native = this.native;
          query.handleError(err);
        });
      };
      if (this._hasActiveQuery()) {
        enqueueError(this._activeQuery);
        this._activeQuery = null;
      }
      this._queryQueue.forEach(enqueueError);
      this._queryQueue.length = 0;
    };
    Client2.prototype._connect = function(cb) {
      const self = this;
      if (this._connecting) {
        process.nextTick(() => cb(new Error("Client has already been connected. You cannot reuse a client.")));
        return;
      }
      this._connecting = true;
      this.connectionParameters.getLibpqConnectionString(function(err, conString) {
        if (self.connectionParameters.nativeConnectionString) conString = self.connectionParameters.nativeConnectionString;
        if (err) return cb(err);
        self.native.connect(conString, function(err2) {
          if (err2) {
            self.native.end();
            return cb(err2);
          }
          self._connected = true;
          self.native.on("error", function(err3) {
            self._queryable = false;
            self._errorAllQueries(err3);
            self.emit("error", err3);
          });
          self.native.on("notification", function(msg) {
            self.emit("notification", {
              channel: msg.relname,
              payload: msg.extra
            });
          });
          self.emit("connect");
          self._pulseQueryQueue(true);
          cb(null, this);
        });
      });
    };
    Client2.prototype.connect = function(callback) {
      if (callback) {
        this._connect(callback);
        return;
      }
      return new this._Promise((resolve, reject) => {
        this._connect((error) => {
          if (error) {
            reject(error);
          } else {
            resolve(this);
          }
        });
      });
    };
    Client2.prototype.query = function(config2, values, callback) {
      let query;
      let result;
      let readTimeout;
      let readTimeoutTimer;
      let queryCallback;
      if (config2 === null || config2 === void 0) {
        throw new TypeError("Client was passed a null or undefined query");
      } else if (typeof config2.submit === "function") {
        readTimeout = config2.query_timeout || this.connectionParameters.query_timeout;
        result = query = config2;
        if (typeof values === "function") {
          config2.callback = values;
        }
      } else {
        readTimeout = config2.query_timeout || this.connectionParameters.query_timeout;
        query = new NativeQuery(config2, values, callback);
        if (!query.callback) {
          let resolveOut, rejectOut;
          result = new this._Promise((resolve, reject) => {
            resolveOut = resolve;
            rejectOut = reject;
          }).catch((err) => {
            Error.captureStackTrace(err);
            throw err;
          });
          query.callback = (err, res) => err ? rejectOut(err) : resolveOut(res);
        }
      }
      if (readTimeout) {
        queryCallback = query.callback || (() => {
        });
        readTimeoutTimer = setTimeout(() => {
          const error = new Error("Query read timeout");
          process.nextTick(() => {
            query.handleError(error, this.connection);
          });
          queryCallback(error);
          query.callback = () => {
          };
          const index = this._queryQueue.indexOf(query);
          if (index > -1) {
            this._queryQueue.splice(index, 1);
          }
          this._pulseQueryQueue();
        }, readTimeout);
        query.callback = (err, res) => {
          clearTimeout(readTimeoutTimer);
          queryCallback(err, res);
        };
      }
      if (!this._queryable) {
        query.native = this.native;
        process.nextTick(() => {
          query.handleError(new Error("Client has encountered a connection error and is not queryable"));
        });
        return result;
      }
      if (this._ending) {
        query.native = this.native;
        process.nextTick(() => {
          query.handleError(new Error("Client was closed and is not queryable"));
        });
        return result;
      }
      if (this._queryQueue.length > 0 && !this.pipeline) {
        queryQueueLengthDeprecationNotice();
      }
      this._queryQueue.push(query);
      this._pulseQueryQueue();
      return result;
    };
    Client2.prototype.end = function(cb) {
      const self = this;
      this._ending = true;
      if (this._connecting && !this._connected) {
        this.once("connect", () => {
          this.end(() => {
          });
        });
      }
      let result;
      if (!cb) {
        result = new this._Promise(function(resolve, reject) {
          cb = (err) => err ? reject(err) : resolve();
        });
      }
      const doEnd = function() {
        self.native.end(function() {
          self._connected = false;
          self._errorAllQueries(new Error("Connection terminated"));
          process.nextTick(() => {
            self.emit("end");
            if (cb) cb();
          });
        });
      };
      if (this.pipeline && (this._pipelineInFlight || this._queryQueue.length > 0)) {
        this.once("drain", doEnd);
      } else {
        doEnd();
      }
      return result;
    };
    Client2.prototype._hasActiveQuery = function() {
      return this._activeQuery && this._activeQuery.state !== "error" && this._activeQuery.state !== "end";
    };
    Client2.prototype._pulseQueryQueue = function(initialConnection) {
      if (!this._connected) {
        return;
      }
      if (this.pipeline && !initialConnection) {
        return this._pulsePipelinedQueryQueue();
      }
      if (this._hasActiveQuery()) {
        return;
      }
      const query = this._queryQueue.shift();
      if (!query) {
        if (!initialConnection) {
          this.emit("drain");
        }
        return;
      }
      this._activeQuery = query;
      query.submit(this);
      const self = this;
      query.once("_done", function() {
        self._pulseQueryQueue();
      });
    };
    Client2.prototype._pulsePipelinedQueryQueue = function() {
      if (!this._connected || this._pipelineInFlight) {
        return;
      }
      if (this._queryQueue.length === 0) {
        if (this.hasExecuted) {
          this.emit("drain");
        }
        return;
      }
      this._pipelineInFlight = true;
      const self = this;
      const queries = [];
      const nativeQueries = [];
      const utils = require_utils();
      while (this._queryQueue.length > 0) {
        const query = this._queryQueue.shift();
        this.hasExecuted = true;
        nativeQueries.push(query);
        const values = query.values ? query.values.map(utils.prepareValue) : null;
        const pipelineEntry = { text: query.text, name: query.name, arrayMode: query._arrayMode };
        if (values) {
          pipelineEntry.values = values;
        }
        if (query.name && this.namedQueries[query.name]) {
          pipelineEntry._alreadyPrepared = true;
        }
        queries.push(pipelineEntry);
      }
      this.native.pipeline(queries, function(err, results) {
        self._pipelineInFlight = false;
        if (err) {
          self._connected = false;
          self._queryable = false;
          for (let i = 0; i < nativeQueries.length; i++) {
            const q = nativeQueries[i];
            q.native = self.native;
            q.handleError(err);
          }
          self._errorAllQueries(err);
          self.emit("error", err);
          self.emit("end");
          return;
        }
        for (let i = 0; i < nativeQueries.length; i++) {
          const q = nativeQueries[i];
          const r = results[i];
          q.native = self.native;
          if (r.err) {
            q.handleError(r.err);
          } else {
            if (q.name) {
              self.namedQueries[q.name] = q.text;
            }
            q.state = "end";
            q.emit("end", r.result);
            if (q.callback) {
              q.callback(null, r.result);
            }
          }
          setImmediate(function() {
            q.emit("_done");
          });
        }
        self._pulsePipelinedQueryQueue();
      });
    };
    Client2.prototype.cancel = function(query) {
      if (this._activeQuery === query) {
        this.native.cancel(function() {
        });
      } else if (this._queryQueue.indexOf(query) !== -1) {
        this._queryQueue.splice(this._queryQueue.indexOf(query), 1);
      }
    };
    Client2.prototype.ref = function() {
    };
    Client2.prototype.unref = function() {
    };
    Client2.prototype.setTypeParser = function(oid, format, parseFn) {
      return this._types.setTypeParser(oid, format, parseFn);
    };
    Client2.prototype.getTypeParser = function(oid, format) {
      return this._types.getTypeParser(oid, format);
    };
    Client2.prototype.isConnected = function() {
      return this._connected;
    };
    Client2.prototype.getTransactionStatus = function() {
      return this.native.getTransactionStatus();
    };
  }
});

// node_modules/pg/lib/native/index.js
var require_native = __commonJS({
  "node_modules/pg/lib/native/index.js"(exports, module) {
    "use strict";
    module.exports = require_client2();
  }
});

// node_modules/pg/lib/index.js
var require_lib2 = __commonJS({
  "node_modules/pg/lib/index.js"(exports, module) {
    "use strict";
    var Client2 = require_client();
    var defaults2 = require_defaults();
    var Connection2 = require_connection();
    var Result2 = require_result();
    var utils = require_utils();
    var Pool2 = require_pg_pool();
    var TypeOverrides2 = require_type_overrides();
    var { DatabaseError: DatabaseError2 } = require_dist();
    var { escapeIdentifier: escapeIdentifier2, escapeLiteral: escapeLiteral2 } = require_utils();
    var poolFactory = (Client3) => {
      return class BoundPool extends Pool2 {
        constructor(options) {
          super(options, Client3);
        }
      };
    };
    var PG = function(clientConstructor2) {
      this.defaults = defaults2;
      this.Client = clientConstructor2;
      this.Query = this.Client.Query;
      this.Pool = poolFactory(this.Client);
      this._pools = [];
      this.Connection = Connection2;
      this.types = require_pg_types();
      this.DatabaseError = DatabaseError2;
      this.TypeOverrides = TypeOverrides2;
      this.escapeIdentifier = escapeIdentifier2;
      this.escapeLiteral = escapeLiteral2;
      this.Result = Result2;
      this.utils = utils;
    };
    var clientConstructor = Client2;
    var forceNative = false;
    try {
      forceNative = !!process.env.NODE_PG_FORCE_NATIVE;
    } catch {
    }
    if (forceNative) {
      clientConstructor = require_native();
    }
    module.exports = new PG(clientConstructor);
    Object.defineProperty(module.exports, "native", {
      configurable: true,
      enumerable: false,
      get() {
        let native = null;
        try {
          native = new PG(require_native());
        } catch (err) {
          if (err.code !== "MODULE_NOT_FOUND") {
            throw err;
          }
        }
        Object.defineProperty(module.exports, "native", {
          value: native
        });
        return native;
      }
    });
  }
});

// node_modules/pg/esm/index.mjs
var import_lib = __toESM(require_lib2(), 1);
var Client = import_lib.default.Client;
var Pool = import_lib.default.Pool;
var Connection = import_lib.default.Connection;
var types = import_lib.default.types;
var Query = import_lib.default.Query;
var DatabaseError = import_lib.default.DatabaseError;
var escapeIdentifier = import_lib.default.escapeIdentifier;
var escapeLiteral = import_lib.default.escapeLiteral;
var Result = import_lib.default.Result;
var TypeOverrides = import_lib.default.TypeOverrides;
var defaults = import_lib.default.defaults;
var esm_default = import_lib.default;

// src/db.mjs
import { AsyncLocalStorage } from "node:async_hooks";

// src/config.mjs
var config = {
  port: Number(process.env.PORT || 3030),
  host: process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1"),
  databaseUrl: process.env.DATABASE_URL || ""
};
function readiness() {
  const jwtConfigured = Boolean(process.env.SAAS_JWT_SECRET && process.env.SAAS_JWT_SECRET.length >= 32);
  const bootstrapConfigured = Boolean(process.env.SAAS_BOOTSTRAP_SECRET && process.env.SAAS_BOOTSTRAP_SECRET.length >= 32);
  return {
    databaseConfigured: Boolean(config.databaseUrl),
    jwtConfigured,
    bootstrapConfigured,
    saasConfigured: jwtConfigured && bootstrapConfigured,
    tenantRegistrationEnabled: Boolean(process.env.SAAS_TENANT_REGISTRATION_SECRET),
    inegiConfigured: Boolean(process.env.INEGI_API_TOKEN),
    accountingConnectorConfigured: Boolean(process.env.ACCOUNTANT_API_BASE_URL && process.env.ACCOUNTING_CONNECTOR_ENCRYPTION_KEY)
  };
}

// src/db.mjs
var pool;
var requestDatabase = new AsyncLocalStorage();
function scopedPool(client) {
  const query = client.query.bind(client);
  return {
    query,
    async connect() {
      return {
        query,
        release() {
        }
      };
    }
  };
}
function withDatabaseClient(client, callback) {
  return requestDatabase.run(scopedPool(client), callback);
}
async function withRequestDatabase(connectionString, callback) {
  if (!connectionString || typeof connectionString !== "string") {
    throw new Error("A PostgreSQL connection string is required.");
  }
  const client = new esm_default.Client({
    connectionString,
    ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : void 0
  });
  await client.connect();
  return withDatabaseClient(client, callback);
}
function getPool() {
  const requestScoped = requestDatabase.getStore();
  if (requestScoped) return requestScoped;
  if (!config.databaseUrl) throw new Error("DATABASE_URL is not configured.");
  if (!pool) {
    pool = new esm_default.Pool({
      connectionString: config.databaseUrl,
      max: 5,
      ssl: process.env.PGSSL === "true" ? { rejectUnauthorized: true } : void 0
    });
    pool.on("error", (error) => {
      process.stderr.write("[nodaltra-db] idle pool error: " + (error?.message || error) + "\\n");
    });
  }
  return pool;
}

// src/saas/auth.mjs
import crypto2 from "node:crypto";
import { promisify } from "node:util";
var scrypt = promisify(crypto2.scrypt);
var encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
var safeEqual = (left, right) => {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto2.timingSafeEqual(a, b);
};
async function hashPassword(password) {
  const value = String(password ?? "");
  if (value.length < 12 || value.length > 200) throw new Error("Password must contain 12 to 200 characters.");
  const salt = crypto2.randomBytes(16).toString("base64url");
  const derived = await scrypt(value, salt, 64);
  return "scrypt$" + salt + "$" + Buffer.from(derived).toString("base64url");
}
async function verifyPassword(password, stored) {
  const [algorithm, salt, hash] = String(stored ?? "").split("$");
  if (algorithm !== "scrypt" || !salt || !hash) return false;
  const derived = await scrypt(String(password ?? ""), salt, 64);
  return safeEqual(Buffer.from(derived).toString("base64url"), hash);
}
function issueAccessToken({ userId, tenantId, role }, secret, ttlSeconds = 43200) {
  if (!secret || String(secret).length < 32) throw new Error("SAAS_JWT_SECRET must contain at least 32 characters.");
  if (!userId || !tenantId) throw new Error("userId and tenantId are required to issue an access token.");
  if (!["owner", "admin", "operator", "viewer"].includes(role)) throw new Error("Unsupported tenant role.");
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1) throw new Error("ttlSeconds must be a positive integer.");
  const now = Math.floor(Date.now() / 1e3);
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub: userId,
    tid: tenantId,
    role,
    iat: now,
    exp: now + ttlSeconds,
    iss: "nodaltra-agro-saas",
    aud: "nodaltra-agro-api"
  });
  const unsigned = header + "." + payload;
  const signature = crypto2.createHmac("sha256", secret).update(unsigned).digest("base64url");
  return unsigned + "." + signature;
}
function verifyAccessToken(token, secret) {
  if (!secret || String(secret).length < 32) return null;
  const parts = String(token ?? "").split(".");
  if (parts.length !== 3) return null;
  const unsigned = parts[0] + "." + parts[1];
  const signature = crypto2.createHmac("sha256", secret).update(unsigned).digest("base64url");
  if (!safeEqual(signature, parts[2])) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1e3);
    if (header.alg !== "HS256" || payload.iss !== "nodaltra-agro-saas" || payload.aud !== "nodaltra-agro-api" || !payload.sub || !payload.tid || !["owner", "admin", "operator", "viewer"].includes(payload.role) || !Number.isInteger(payload.exp) || payload.exp <= now) return null;
    return { userId: payload.sub, tenantId: payload.tid, role: payload.role, expiresAt: payload.exp };
  } catch {
    return null;
  }
}
function requestIdentity(req, secret) {
  const bearer = String(req.headers.authorization ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  const cookieHeader = String(req.headers.cookie ?? "");
  const cookie = cookieHeader.split(";").map((x) => x.trim()).find((x) => x.startsWith("nodaltra_access="));
  const cookieToken = cookie ? cookie.slice("nodaltra_access=".length) : null;
  const token = bearer || cookieToken;
  return token ? verifyAccessToken(token, secret) : null;
}
function verifyBootstrapSecret(provided, expected) {
  if (!provided || !expected) return false;
  return safeEqual(String(provided), String(expected));
}
function normalizeEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("A valid email address is required.");
  return email;
}

// src/saas/context.mjs
async function withTenant(identity, callback) {
  if (!identity?.tenantId || !identity?.userId) throw new Error("Tenant identity is required.");
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT set_config('app.tenant_id',$1,true), set_config('app.user_id',$2,true)",
      [identity.tenantId, identity.userId]
    );
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
    });
    throw error;
  } finally {
    client.release();
  }
}

// src/agri/domain.mjs
var validUnits = /* @__PURE__ */ new Set(["kg", "ton", "piece", "head", "liter", "box", "crate", "dozen", "hive"]);
var validKinds = /* @__PURE__ */ new Set(["crop", "livestock", "animal_product"]);
function normalizeText(value, field, { max = 180 } = {}) {
  const text = String(value ?? "").trim();
  if (!text || text.length > max) throw new Error(field + " is required and must be shorter than " + max + " characters.");
  return text;
}
function nonNegative(value, field, { allowNull = false } = {}) {
  if ((value === null || value === void 0 || value === "") && allowNull) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(field + " must be a finite non-negative number.");
  return number;
}
function validateProductionLot(input) {
  const productionKind = normalizeText(input.productionKind, "productionKind", { max: 30 });
  if (!validKinds.has(productionKind)) throw new Error("Unsupported productionKind.");
  const unit = normalizeText(input.unit, "unit", { max: 12 });
  if (!validUnits.has(unit)) throw new Error("Unsupported unit.");
  const available = nonNegative(input.availableQuantity ?? 0, "availableQuantity");
  const reserved = nonNegative(input.reservedQuantity ?? 0, "reservedQuantity");
  if (reserved > available) throw new Error("reservedQuantity cannot exceed availableQuantity.");
  const quality = input.qualityGrade === null || input.qualityGrade === void 0 || input.qualityGrade === "" ? null : Number(input.qualityGrade);
  if (quality !== null && (!Number.isInteger(quality) || quality < 1 || quality > 5)) throw new Error("qualityGrade must be an integer from 1 to 5.");
  return {
    lotCode: normalizeText(input.lotCode, "lotCode", { max: 80 }),
    productionKind,
    commodity: normalizeText(input.commodity, "commodity", { max: 100 }),
    varietyOrBreed: input.varietyOrBreed ? String(input.varietyOrBreed).trim().slice(0, 100) : null,
    unit,
    plannedQuantity: nonNegative(input.plannedQuantity, "plannedQuantity", { allowNull: true }),
    actualQuantity: nonNegative(input.actualQuantity ?? 0, "actualQuantity"),
    availableQuantity: available,
    reservedQuantity: reserved,
    expectedHarvestAt: input.expectedHarvestAt || null,
    harvestedAt: input.harvestedAt || null,
    expiresAt: input.expiresAt || null,
    shelfLifeDays: input.shelfLifeDays === void 0 || input.shelfLifeDays === null || input.shelfLifeDays === "" ? null : nonNegative(input.shelfLifeDays, "shelfLifeDays"),
    qualityGrade: quality,
    notes: input.notes ? String(input.notes).trim().slice(0, 2e3) : null
  };
}
var clamp = (n, min = 0, max = 100) => Math.max(min, Math.min(max, n));
function riskBand(score) {
  if (score >= 70) return "critical";
  if (score >= 55) return "high";
  if (score >= 30) return "moderate";
  return "low";
}
function addFactor(factors, code, weight, condition, detail, action) {
  if (!condition) return;
  factors.push({ code, points: weight, detail, action });
}
function assessLossRisk(input) {
  const kind = input.productionKind || input.kind;
  if (!validKinds.has(kind)) throw new Error("A valid productionKind is required.");
  const optionalNumber = (field, { min = -Infinity, max = Infinity } = {}) => {
    const raw = input[field];
    if (raw === void 0 || raw === null || typeof raw === "string" && raw.trim() === "") return null;
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new Error(field + " must be a finite number when provided.");
    if (value < min) throw new Error(field + " must be at least " + min + ".");
    if (value > max) throw new Error(field + " must be at most " + max + ".");
    return value;
  };
  const factors = [];
  if (kind === "crop" || kind === "animal_product") {
    const expiry2 = optionalNumber("daysToExpiry");
    if (expiry2 !== null) {
      if (expiry2 <= 1) addFactor(factors, "near_expiry", 30, true, "One day or less of shelf life remains; a negative value means the lot is already expired.", "Prioritize same-day sale, processing or controlled storage.");
      else if (expiry2 <= 3) addFactor(factors, "short_shelf_life", 22, true, "Three days or less of shelf life remain.", "Match to buyers and reserve transport immediately.");
      else if (expiry2 <= 7) addFactor(factors, "limited_shelf_life", 12, true, "Seven days or less of shelf life remain.", "Publish confirmed availability and delivery window.");
    }
    const storage = optionalNumber("storageCoverageRatio", { min: 0 });
    if (storage !== null) {
      if (storage < 1) addFactor(factors, "storage_gap", 22, true, "Available storage capacity is below the lot requirement.", "Arrange verified overflow storage or accelerate dispatch.");
      else if (storage < 1.2) addFactor(factors, "storage_tight", 12, true, "Storage headroom is limited.", "Avoid accepting additional unplanned volume.");
    }
  }
  if (kind === "livestock") {
    const feed = optionalNumber("feedCoverDays", { min: 0 });
    if (feed !== null) {
      if (feed <= 3) addFactor(factors, "feed_shortage_critical", 25, true, "Feed coverage is three days or less.", "Secure feed supply and validate delivery before the next ration cycle.");
      else if (feed <= 7) addFactor(factors, "feed_shortage_high", 18, true, "Feed coverage is seven days or less.", "Replenish feed and review consumption assumptions.");
      else if (feed <= 14) addFactor(factors, "feed_cover_limited", 10, true, "Feed coverage is two weeks or less.", "Plan replenishment and monitor consumption.");
    }
    const mortality = optionalNumber("mortality30dPct", { min: 0, max: 100 });
    if (mortality !== null) {
      if (mortality >= 5) addFactor(factors, "mortality_signal_high", 25, true, "Reported 30-day mortality is at least 5%.", "Escalate to the producer's qualified animal-health professional; this system does not diagnose disease.");
      else if (mortality >= 2) addFactor(factors, "mortality_signal", 16, true, "Reported 30-day mortality is at least 2%.", "Review batch records and consult a qualified animal-health professional.");
      else if (mortality >= 1) addFactor(factors, "mortality_signal_watch", 8, true, "Reported 30-day mortality is at least 1%.", "Review trend and recording completeness.");
    }
  }
  const demand = optionalNumber("committedDemandRatio", { min: 0, max: 1 });
  if (demand !== null) {
    if (demand < 0.25) addFactor(factors, "weak_demand_coverage", 18, true, "Less than 25% of available quantity is covered by confirmed demand.", "Open buyer matching and prioritize high-risk lots.");
    else if (demand < 0.5) addFactor(factors, "partial_demand_coverage", 12, true, "Less than half of available quantity is covered by confirmed demand.", "Seek additional buyers before the next availability checkpoint.");
    else if (demand < 0.75) addFactor(factors, "demand_gap", 6, true, "At least 25% of available quantity remains uncommitted.", "Monitor buyer confirmations.");
  }
  const delay = optionalNumber("transportDelayDays", { min: 0 });
  if (delay !== null) {
    if (delay >= 3) addFactor(factors, "transport_delay_high", 16, true, "Expected transport delay is three days or more.", "Reconfirm carrier, delivery slot and product suitability for transit.");
    else if (delay >= 1) addFactor(factors, "transport_delay", 9, true, "Expected transport delay is at least one day.", "Reconfirm dispatch and receiving windows.");
  }
  const weather = optionalNumber("weatherRiskIndex", { min: 0, max: 100 });
  if (weather !== null && weather > 0) {
    addFactor(factors, "weather_exposure", Math.round(weather * 0.18), true, "Weather exposure index supplied by the operator or an identified data source is " + weather + "/100.", "Check source timestamp and local forecast before operational changes.");
  }
  const volatility = optionalNumber("marketVolatilityIndex", { min: 0, max: 100 });
  if (volatility !== null && volatility > 0) {
    addFactor(factors, "market_volatility", Math.round(volatility * 0.12), true, "Market volatility index supplied by the operator or a verified data source is " + volatility + "/100.", "Avoid price commitments beyond the validity of the quote.");
  }
  const score = clamp(factors.reduce((sum, item) => sum + item.points, 0));
  const available = nonNegative(input.availableQuantity ?? 0, "availableQuantity");
  const reserved = nonNegative(input.reservedQuantity ?? 0, "reservedQuantity");
  if (reserved > available) throw new Error("reservedQuantity cannot exceed availableQuantity.");
  const exposedQuantity = Math.max(0, available - reserved);
  const recommendations = [...new Set(factors.map((f) => f.action))];
  if (!factors.length) recommendations.push("Capture shelf-life, storage, demand and logistics inputs before assigning an operational risk level.");
  return {
    modelVersion: "rules-v1",
    riskScore: score,
    riskLevel: riskBand(score),
    exposedQuantity,
    factors,
    recommendedActions: recommendations,
    calibration: "heuristic_not_probability",
    disclaimer: "Operational screening score only. It is not a probability of loss, a diagnosis, a yield forecast or a guaranteed quantity of waste."
  };
}
function matchSupplyToDemand(lots, requirements) {
  const matches = [];
  const toComparable = (quantity, fromUnit, toUnit) => {
    if (fromUnit === toUnit) return Number(quantity);
    if (fromUnit === "kg" && toUnit === "ton") return Number(quantity) / 1e3;
    if (fromUnit === "ton" && toUnit === "kg") return Number(quantity) * 1e3;
    return null;
  };
  const overlaps = (aStart, aEnd, bStart, bEnd) => {
    const a0 = aStart ? Date.parse(aStart) : null, a1 = aEnd ? Date.parse(aEnd) : null;
    const b0 = bStart ? Date.parse(bStart) : null, b1 = bEnd ? Date.parse(bEnd) : null;
    if (a0 !== null && Number.isNaN(a0) || a1 !== null && Number.isNaN(a1) || b0 !== null && Number.isNaN(b0) || b1 !== null && Number.isNaN(b1)) return false;
    if (a1 !== null && b0 !== null && a1 < b0) return false;
    if (b1 !== null && a0 !== null && b1 < a0) return false;
    return true;
  };
  for (const lot of lots) {
    const available = Number(lot.availableQuantity ?? lot.available_quantity ?? 0) - Number(lot.reservedQuantity ?? lot.reserved_quantity ?? 0);
    if (!Number.isFinite(available) || available <= 0) continue;
    for (const req of requirements) {
      if (String(lot.commodity).toLocaleLowerCase("es-MX") !== String(req.commodity).toLocaleLowerCase("es-MX")) continue;
      if ((lot.productionKind ?? lot.production_kind) !== (req.productionKind ?? req.production_kind)) continue;
      const lotUnit = lot.unit;
      const reqUnit = req.unit;
      const requiredComparable = toComparable(req.quantity, reqUnit, lotUnit);
      if (requiredComparable === null || requiredComparable <= 0 || available < requiredComparable) continue;
      const grade = Number(lot.qualityGrade ?? lot.quality_grade ?? NaN);
      const minGrade = Number(req.minimumQuality ?? req.minimum_quality ?? NaN);
      if (Number.isFinite(minGrade) && (!Number.isFinite(grade) || grade < minGrade)) continue;
      if (!overlaps(
        lot.availableFrom ?? lot.available_from,
        lot.availableUntil ?? lot.available_until,
        req.neededFrom ?? req.needed_from,
        req.neededUntil ?? req.needed_until
      )) continue;
      const price = Number(lot.unitPriceMxn ?? lot.unit_price_mxn ?? NaN);
      const target = Number(req.targetPriceMxn ?? req.target_price_mxn ?? NaN);
      const priceInRequirementUnit = Number.isFinite(price) ? lotUnit === reqUnit ? price : lotUnit === "ton" && reqUnit === "kg" ? price / 1e3 : lotUnit === "kg" && reqUnit === "ton" ? price * 1e3 : NaN : NaN;
      if (Number.isFinite(target) && Number.isFinite(priceInRequirementUnit) && priceInRequirementUnit > target) continue;
      const lotState = String(lot.state ?? lot.state_name ?? "").toLocaleLowerCase("es-MX");
      const destination = String(req.destinationState ?? req.destination_state ?? req.state ?? "").toLocaleLowerCase("es-MX");
      const locationMatch = lotState && destination ? lotState === destination : null;
      const score = clamp(60 + (Number.isFinite(grade) && Number.isFinite(minGrade) ? Math.min(20, Math.max(0, (grade - minGrade) * 5)) : 0) + (Number.isFinite(target) && Number.isFinite(priceInRequirementUnit) ? 10 : 0) + (locationMatch === true ? 5 : 0), 0, 100);
      matches.push({
        lotId: lot.id ?? lot.lotId,
        offerId: lot.offerId ?? lot.offer_id ?? lot.id,
        publicOfferId: lot.publicOfferId ?? lot.public_offer_id ?? lot.id,
        requirementId: req.id ?? req.requirementId,
        buyerId: req.buyerId ?? req.buyer_id ?? null,
        buyerName: req.buyerName ?? req.buyer_name ?? null,
        publicDemandId: req.publicDemandId ?? req.public_demand_id ?? null,
        availableQuantity: available,
        requestedQuantity: requiredComparable,
        unit: lotUnit,
        unitPriceMxn: Number.isFinite(price) ? price : null,
        unitPriceInRequirementUnitMxn: Number.isFinite(priceInRequirementUnit) ? priceInRequirementUnit : null,
        priceCheckRequired: !Number.isFinite(target) || !Number.isFinite(priceInRequirementUnit),
        locationMatch,
        matchScore: score
      });
    }
  }
  return matches.sort((a, b) => b.matchScore - a.matchScore);
}
function validateMarketObservation(input) {
  const min = input.priceMinMxn === null || input.priceMinMxn === void 0 ? null : nonNegative(input.priceMinMxn, "priceMinMxn");
  const typical = input.priceTypicalMxn === null || input.priceTypicalMxn === void 0 ? null : nonNegative(input.priceTypicalMxn, "priceTypicalMxn");
  const max = input.priceMaxMxn === null || input.priceMaxMxn === void 0 ? null : nonNegative(input.priceMaxMxn, "priceMaxMxn");
  if (min !== null && max !== null && min > max) throw new Error("priceMinMxn must be between min and max (minimum cannot exceed maximum).");
  if (typical !== null && (min !== null && typical < min || max !== null && typical > max)) throw new Error("priceTypicalMxn must be between min and max.");
  const sourceClass = normalizeText(input.sourceClass, "sourceClass", { max: 40 });
  if (!["official_statistical", "public_reference", "producer_quote", "buyer_quote", "operator_verified"].includes(sourceClass)) throw new Error("Unsupported sourceClass.");
  return { priceMinMxn: min, priceTypicalMxn: typical, priceMaxMxn: max, sourceClass };
}
function assessShipmentEvent({ eventType, temperatureC, minTemperatureC, maxTemperatureC, coldChainRequired }) {
  const allowed3 = /* @__PURE__ */ new Set(["ready", "dispatched", "checkpoint", "temperature_reading", "delay", "incident", "delivered", "cancelled"]);
  if (!allowed3.has(eventType)) throw new Error("Unsupported shipment event type.");
  const hasTemp = temperatureC !== void 0 && temperatureC !== null && temperatureC !== "";
  const temperature = hasTemp ? Number(temperatureC) : null;
  if (hasTemp && !Number.isFinite(temperature)) throw new Error("temperatureC must be numeric.");
  const boundsKnown = minTemperatureC !== null && minTemperatureC !== void 0 && maxTemperatureC !== null && maxTemperatureC !== void 0;
  const excursion = Boolean(coldChainRequired && hasTemp && boundsKnown && (temperature < Number(minTemperatureC) || temperature > Number(maxTemperatureC)));
  return {
    eventType,
    temperatureC: temperature,
    coldChainExcursion: excursion,
    severity: excursion ? "high" : "none",
    action: excursion ? "Create an incident, preserve the reading and evidence, and request a human quality disposition before delivery." : null
  };
}

// src/agri/repository.mjs
async function bootstrapTenant({ tenantName, tenantSlug, displayName, email, password }, pool2) {
  const client = await pool2.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(72419031)");
    const existing = await client.query("SELECT 1 FROM saas_tenants LIMIT 1");
    if (existing.rowCount) throw new Error("Initial tenant bootstrap has already been completed.");
    const userEmail = normalizeEmail(email);
    const passwordHash = await hashPassword(password);
    const tenant = await client.query(
      "INSERT INTO saas_tenants(slug,name) VALUES($1,$2) RETURNING id,slug,name",
      [String(tenantSlug).toLowerCase(), String(tenantName).trim()]
    );
    const user = await client.query(
      "INSERT INTO saas_users(email,password_hash,display_name) VALUES($1,$2,$3) RETURNING id,email,display_name",
      [userEmail, passwordHash, String(displayName || "").trim()]
    );
    await client.query(
      "INSERT INTO saas_memberships(tenant_id,user_id,role) VALUES($1,$2,'owner')",
      [tenant.rows[0].id, user.rows[0].id]
    );
    await client.query("COMMIT");
    return { tenant: tenant.rows[0], user: user.rows[0], role: "owner", userId: user.rows[0].id, tenantId: tenant.rows[0].id };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
    });
    throw error;
  } finally {
    client.release();
  }
}
async function registerTenant({ tenantName, tenantSlug, displayName, email, password }, pool2, verifyPassword2) {
  const client = await pool2.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [String(tenantSlug || "").toLowerCase()]);
    const slug = String(tenantSlug || "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{2,47}$/.test(slug)) throw new Error("tenantSlug must be 3 to 48 lowercase letters, numbers or hyphens.");
    const userEmail = normalizeEmail(email);
    const tenant = await client.query(
      "INSERT INTO saas_tenants(slug,name) VALUES($1,$2) RETURNING id,slug,name",
      [slug, requiredTenantName(tenantName)]
    );
    const existing = await client.query("SELECT id,email,display_name,password_hash FROM saas_users WHERE lower(email)=lower($1)", [userEmail]);
    let user;
    if (existing.rows[0]) {
      if (!await verifyPassword2(password, existing.rows[0].password_hash)) {
        throw new Error("This email already has an account. Enter its existing password to add another workspace.");
      }
      user = { id: existing.rows[0].id, email: existing.rows[0].email, display_name: existing.rows[0].display_name };
    } else {
      const passwordHash = await hashPassword(password);
      const inserted = await client.query(
        "INSERT INTO saas_users(email,password_hash,display_name) VALUES($1,$2,$3) RETURNING id,email,display_name",
        [userEmail, passwordHash, String(displayName || "").trim()]
      );
      user = inserted.rows[0];
    }
    await client.query("INSERT INTO saas_memberships(tenant_id,user_id,role) VALUES($1,$2,'owner')", [tenant.rows[0].id, user.id]);
    await client.query("COMMIT");
    return { tenant: tenant.rows[0], user, role: "owner", userId: user.id, tenantId: tenant.rows[0].id };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
    });
    throw error;
  } finally {
    client.release();
  }
}
function requiredTenantName(value) {
  const name = String(value || "").trim();
  if (!name || name.length > 160) throw new Error("tenantName is required and must be 160 characters or less.");
  return name;
}
async function loginUser({ tenantSlug, email }, password, pool2, verifyPassword2) {
  const { rows } = await pool2.query(
    "SELECT u.id AS user_id,u.email,u.password_hash,u.display_name,t.id AS tenant_id,t.slug,t.name AS tenant_name,m.role FROM saas_users u JOIN saas_memberships m ON m.user_id=u.id JOIN saas_tenants t ON t.id=m.tenant_id WHERE lower(u.email)=lower($1) AND t.slug=$2 AND t.status='active' LIMIT 1",
    [normalizeEmail(email), String(tenantSlug ?? "").trim().toLowerCase()]
  );
  if (!rows[0] || !await verifyPassword2(password, rows[0].password_hash)) return null;
  return {
    userId: rows[0].user_id,
    tenantId: rows[0].tenant_id,
    role: rows[0].role,
    user: { id: rows[0].user_id, email: rows[0].email, displayName: rows[0].display_name },
    tenant: { id: rows[0].tenant_id, slug: rows[0].slug, name: rows[0].tenant_name }
  };
}
async function createTenantMember(client, input) {
  const email = normalizeEmail(input.email);
  const passwordHash = await hashPassword(input.password);
  const role = input.role || "operator";
  if (!["admin", "operator", "viewer"].includes(role)) throw new Error("Invalid member role.");
  const inserted = await client.query(
    "INSERT INTO saas_users(email,password_hash,display_name) VALUES($1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING id,email,display_name",
    [email, passwordHash, String(input.displayName || "").trim()]
  );
  let member = inserted.rows[0];
  if (!member) {
    const existing = await client.query("SELECT id,email,display_name FROM saas_users WHERE lower(email)=lower($1)", [email]);
    member = existing.rows[0];
  }
  if (!member) throw new Error("Unable to resolve the invited account.");
  await client.query(
    "INSERT INTO saas_memberships(tenant_id,user_id,role) VALUES($1,$2,$3) ON CONFLICT (tenant_id,user_id) DO UPDATE SET role=EXCLUDED.role",
    [input.tenantId, member.id, role]
  );
  return { user: member, role, accountExisted: inserted.rowCount === 0 };
}
async function dashboard(client) {
  const [producers, lots, buyers, offers, orders, shipments, risk] = await Promise.all([
    client.query("SELECT count(*)::int AS count FROM producers"),
    client.query("SELECT count(*)::int AS count,COALESCE(sum(available_quantity-reserved_quantity),0)::numeric AS available FROM production_lots WHERE status NOT IN ('sold','lost','closed')"),
    client.query("SELECT count(*)::int AS count FROM buyers"),
    client.query("SELECT count(*)::int AS count FROM offers WHERE status='published'"),
    client.query("SELECT count(*)::int AS count FROM orders WHERE status IN ('requested','accepted','confirmed')"),
    client.query("SELECT count(*)::int AS count FROM shipments WHERE status IN ('ready','dispatched','in_transit','delayed','incident')"),
    client.query("SELECT count(*)::int AS count FROM loss_assessments WHERE risk_level IN ('high','critical') AND assessed_at > now()-interval '30 days'")
  ]);
  return {
    producers: producers.rows[0].count,
    activeLots: lots.rows[0].count,
    availableQuantity: lots.rows[0].available,
    buyers: buyers.rows[0].count,
    publishedOffers: offers.rows[0].count,
    openOrders: orders.rows[0].count,
    activeShipments: shipments.rows[0].count,
    highRiskLotsRecent: risk.rows[0].count
  };
}
async function createProductionSite(client, input, tenantId, userId) {
  if (input.elevationM !== void 0 && input.elevationM !== null && input.elevationM !== "") {
    const elevation = Number(input.elevationM);
    if (!Number.isInteger(elevation) || elevation < -500 || elevation > 9e3) throw new Error("elevationM must be an integer between -500 and 9000 metres.");
  }
  const { rows } = await client.query(
    "INSERT INTO production_sites(tenant_id,producer_id,name,site_type,state,municipality,locality,latitude,longitude,elevation_m,storage_capacity,storage_capacity_unit) SELECT $1,p.id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12 FROM producers p WHERE p.id=$2 RETURNING *",
    [
      tenantId,
      input.producerId,
      String(input.name || "").trim(),
      input.siteType,
      String(input.state || "").trim(),
      String(input.municipality || "").trim(),
      input.locality || null,
      input.latitude ?? null,
      input.longitude ?? null,
      input.elevationM ?? null,
      input.storageCapacity ?? null,
      input.storageCapacityUnit || null
    ]
  );
  if (!rows[0]) throw new Error("Producer not found in this tenant or required site fields are invalid.");
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,'created','production_site',$3)", [tenantId, userId, rows[0].id]);
  return rows[0];
}
async function listProducers(client) {
  const { rows } = await client.query("SELECT * FROM producers ORDER BY updated_at DESC LIMIT 300");
  return rows;
}
async function createProducer(client, input) {
  const type = String(input.producerType || "");
  if (!["agricultural", "livestock", "mixed"].includes(type)) throw new Error("Invalid producerType.");
  const { rows } = await client.query(
    "INSERT INTO producers(tenant_id,legal_name,display_name,producer_type,tax_id,phone,email,state,municipality,locality,latitude,longitude,notes) VALUES(nodaltra_current_tenant_id(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *",
    [
      String(input.legalName || "").trim(),
      String(input.displayName || input.legalName || "").trim(),
      type,
      input.taxId || null,
      input.phone || null,
      input.email || null,
      String(input.state || "").trim(),
      String(input.municipality || "").trim(),
      input.locality || null,
      input.latitude ?? null,
      input.longitude ?? null,
      input.notes || null
    ]
  );
  if (!rows[0].legal_name || !rows[0].state || !rows[0].municipality) throw new Error("Producer legalName, state and municipality are required.");
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id) VALUES(nodaltra_current_tenant_id(),nodaltra_current_user_id(),'created','producer',$1)", [rows[0].id]);
  return rows[0];
}
async function listLots(client) {
  const { rows } = await client.query(
    "SELECT l.*,p.display_name AS producer_name, s.name AS site_name FROM production_lots l JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id LEFT JOIN production_sites s ON s.id=l.site_id AND s.tenant_id=l.tenant_id ORDER BY l.updated_at DESC LIMIT 500"
  );
  return rows;
}
async function createLot(client, rawInput, tenantId, userId) {
  const input = validateProductionLot(rawInput);
  const producerId = rawInput.producerId;
  const producer = await client.query("SELECT id FROM producers WHERE id=$1", [producerId]);
  if (!producer.rows[0]) throw new Error("Producer not found in this tenant.");
  if (rawInput.siteId) {
    const site = await client.query("SELECT id FROM production_sites WHERE id=$1 AND producer_id=$2", [rawInput.siteId, producerId]);
    if (!site.rows[0]) throw new Error("Production site does not belong to this producer.");
  }
  const { rows } = await client.query(
    "INSERT INTO production_lots(tenant_id,producer_id,site_id,lot_code,production_kind,commodity,variety_or_breed,unit,planned_quantity,actual_quantity,available_quantity,reserved_quantity,expected_harvest_at,harvested_at,expires_at,shelf_life_days,quality_grade,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *",
    [
      tenantId,
      producerId,
      rawInput.siteId || null,
      input.lotCode,
      input.productionKind,
      input.commodity,
      input.varietyOrBreed,
      input.unit,
      input.plannedQuantity,
      input.actualQuantity,
      input.availableQuantity,
      input.reservedQuantity,
      input.expectedHarvestAt,
      input.harvestedAt,
      input.expiresAt,
      input.shelfLifeDays,
      input.qualityGrade,
      input.notes
    ]
  );
  if (input.productionKind === "livestock") {
    const species = rawInput.species;
    const outputType = rawInput.outputType;
    if (species && outputType) {
      await client.query(
        "INSERT INTO livestock_batch_metrics(tenant_id,production_lot_id,species,output_type,animal_count,average_live_weight_kg,feed_cover_days,mortality_30d_pct,next_sale_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          tenantId,
          rows[0].id,
          species,
          outputType,
          rawInput.animalCount ?? null,
          rawInput.averageLiveWeightKg ?? null,
          rawInput.feedCoverDays ?? null,
          rawInput.mortality30dPct ?? null,
          rawInput.nextSaleAt || null
        ]
      );
    }
  }
  await client.query(
    "INSERT INTO traceability_events(tenant_id,production_lot_id,event_type,payload,actor_user_id) VALUES($1,$2,'lot_created',$3::jsonb,$4)",
    [tenantId, rows[0].id, JSON.stringify({ lotCode: input.lotCode, commodity: input.commodity, quantity: input.availableQuantity, unit: input.unit }), userId]
  );
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,'created','production_lot',$3)", [tenantId, userId, rows[0].id]);
  return rows[0];
}
async function assessLot(client, lotId, input, tenantId, userId) {
  const { rows } = await client.query(
    "SELECT l.*,m.feed_cover_days,m.mortality_30d_pct FROM production_lots l LEFT JOIN livestock_batch_metrics m ON m.tenant_id=l.tenant_id AND m.production_lot_id=l.id WHERE l.id=$1",
    [lotId]
  );
  const lot = rows[0];
  if (!lot) return null;
  const assessment = assessLossRisk({
    ...input,
    productionKind: lot.production_kind,
    availableQuantity: Number(lot.available_quantity),
    reservedQuantity: Number(lot.reserved_quantity),
    feedCoverDays: input.feedCoverDays ?? lot.feed_cover_days,
    mortality30dPct: input.mortality30dPct ?? lot.mortality_30d_pct
  });
  const saved = await client.query(
    "INSERT INTO loss_assessments(tenant_id,production_lot_id,model_version,risk_score,risk_level,exposed_quantity,factors,recommended_actions) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb) RETURNING *",
    [
      tenantId,
      lotId,
      assessment.modelVersion,
      assessment.riskScore,
      assessment.riskLevel,
      assessment.exposedQuantity,
      JSON.stringify(assessment.factors),
      JSON.stringify(assessment.recommendedActions)
    ]
  );
  await client.query(
    "INSERT INTO traceability_events(tenant_id,production_lot_id,event_type,payload,actor_user_id) VALUES($1,$2,'loss_recorded',$3::jsonb,$4)",
    [tenantId, lotId, JSON.stringify({ assessmentId: saved.rows[0].id, riskScore: assessment.riskScore, riskLevel: assessment.riskLevel }), userId]
  );
  return { assessment: saved.rows[0], interpretation: assessment.disclaimer, calibration: assessment.calibration };
}
async function listBuyers(client) {
  const { rows } = await client.query("SELECT * FROM buyers ORDER BY updated_at DESC LIMIT 300");
  return rows;
}
async function createBuyer(client, input) {
  const { rows } = await client.query(
    "INSERT INTO buyers(tenant_id,legal_name,display_name,buyer_type,tax_id,contact_name,email,phone,state,municipality,destination_notes) VALUES(nodaltra_current_tenant_id(),$1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *",
    [
      String(input.legalName || "").trim(),
      String(input.displayName || input.legalName || "").trim(),
      input.buyerType || "business",
      input.taxId || null,
      input.contactName || null,
      input.email || null,
      input.phone || null,
      String(input.state || "").trim(),
      String(input.municipality || "").trim(),
      input.destinationNotes || null
    ]
  );
  if (!rows[0].legal_name || !rows[0].state || !rows[0].municipality) throw new Error("Buyer legalName, state and municipality are required.");
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id) VALUES(nodaltra_current_tenant_id(),nodaltra_current_user_id(),'created','buyer',$1)", [rows[0].id]);
  return rows[0];
}
async function createRequirement(client, input, tenantId) {
  const { rows } = await client.query(
    "INSERT INTO buyer_requirements(tenant_id,buyer_id,commodity,production_kind,quantity,unit,minimum_quality,target_price_mxn,needed_from,needed_until,destination_state,destination_municipality) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *",
    [
      tenantId,
      input.buyerId,
      String(input.commodity || "").trim(),
      input.productionKind,
      input.quantity,
      input.unit,
      input.minimumQuality ?? null,
      input.targetPriceMxn ?? null,
      input.neededFrom || null,
      input.neededUntil || null,
      String(input.destinationState || "").trim(),
      String(input.destinationMunicipality || "").trim()
    ]
  );
  return rows[0];
}
async function getMatches(client) {
  const [offers, requirements] = await Promise.all([
    client.query(
      "SELECT o.id AS offer_id,l.id,l.commodity,l.production_kind,l.unit,LEAST(o.quantity-o.reserved_quantity,l.available_quantity-l.reserved_quantity) AS available_quantity,0::numeric AS reserved_quantity,o.unit_price_mxn,l.quality_grade,o.available_from,o.available_until,ps.state,ps.municipality,p.display_name AS producer_name FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id LEFT JOIN production_sites ps ON ps.id=l.site_id AND ps.tenant_id=l.tenant_id WHERE o.status='published' AND p.verification_status='verified' AND o.quantity-o.reserved_quantity>0 AND l.available_quantity-l.reserved_quantity>0"
    ),
    client.query(
      "SELECT r.*,b.display_name AS buyer_name FROM buyer_requirements r JOIN buyers b ON b.id=r.buyer_id AND b.tenant_id=r.tenant_id WHERE r.status='open' AND b.verification_status='verified'"
    )
  ]);
  return matchSupplyToDemand(offers.rows, requirements.rows);
}
async function createOffer(client, input, tenantId) {
  const { rows } = await client.query(
    "INSERT INTO offers(tenant_id,production_lot_id,quantity,unit_price_mxn,minimum_quality,available_from,available_until,delivery_terms,status) SELECT $1,l.id,$3,$4,$5,$6,$7,$8,'published' FROM production_lots l JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id WHERE l.id=$2 AND p.verification_status='verified' AND l.available_quantity-l.reserved_quantity >= $3 AND l.status IN ('ready','harvested','stored') RETURNING *",
    [
      tenantId,
      input.productionLotId,
      input.quantity,
      input.unitPriceMxn,
      input.minimumQuality ?? null,
      input.availableFrom || null,
      input.availableUntil || null,
      input.deliveryTerms || null
    ]
  );
  if (!rows[0]) throw new Error("Lot is not in a publishable state or available quantity is insufficient.");
  return rows[0];
}
async function listOffers(client) {
  const { rows } = await client.query(
    "SELECT o.*,l.commodity,l.unit,l.producer_id FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id WHERE o.status IN ('published','reserved') ORDER BY o.created_at DESC LIMIT 300"
  );
  return rows;
}
async function createShipment(client, input, tenantId) {
  const { rows } = await client.query(
    "INSERT INTO shipments(tenant_id,order_id,carrier_name,vehicle_reference,origin,destination,planned_dispatch_at,estimated_arrival_at,cold_chain_required,min_temperature_c,max_temperature_c) SELECT $1,o.id,$3,$4,$5::jsonb,$6::jsonb,$7,$8,$9,$10,$11 FROM orders o WHERE o.id=$2 AND o.status IN ('accepted','confirmed') RETURNING *",
    [
      tenantId,
      input.orderId,
      input.carrierName || null,
      input.vehicleReference || null,
      JSON.stringify(input.origin || {}),
      JSON.stringify(input.destination || {}),
      input.plannedDispatchAt || null,
      input.estimatedArrivalAt || null,
      input.coldChainRequired === true,
      input.minTemperatureC ?? null,
      input.maxTemperatureC ?? null
    ]
  );
  if (!rows[0]) throw new Error("An accepted or confirmed order is required before creating a shipment.");
  return rows[0];
}
async function listShipments(client) {
  const { rows } = await client.query("SELECT * FROM shipments ORDER BY created_at DESC LIMIT 300");
  return rows;
}
async function recordShipmentEvent(client, shipmentId, input, tenantId, userId, eventResult) {
  const shipment = await client.query(
    "SELECT s.*,o.id AS order_id,o.status AS order_status,o.quantity AS order_quantity,o.offer_id,f.production_lot_id,f.reserved_quantity AS offer_reserved,l.available_quantity,l.reserved_quantity AS lot_reserved FROM shipments s JOIN orders o ON o.id=s.order_id AND o.tenant_id=s.tenant_id JOIN offers f ON f.id=o.offer_id AND f.tenant_id=o.tenant_id JOIN production_lots l ON l.id=f.production_lot_id AND l.tenant_id=f.tenant_id WHERE s.id=$1 FOR UPDATE OF s,o,f,l",
    [shipmentId]
  );
  const row = shipment.rows[0];
  if (!row) return null;
  if (row.status === "delivered" && input.eventType !== "temperature_reading") {
    throw new Error("Shipment is already delivered; a second commercial delivery event is not allowed.");
  }
  if (input.eventType === "delivered" && !row.dispatched_at) {
    throw new Error("Shipment must have a dispatch event before delivery can be confirmed.");
  }
  if (input.eventType === "delivered" && row.status === "incident" && !["accepted", "rejected", "quarantined"].includes(input.qualityDisposition)) {
    throw new Error("A human quality disposition (accepted, rejected or quarantined) is required after a shipment incident.");
  }
  if (input.eventType === "cancelled" && row.dispatched_at) {
    throw new Error("A dispatched shipment cannot be cancelled; create an incident/return workflow.");
  }
  const eventNotes = [
    input.notes || "",
    input.qualityDisposition ? "Quality disposition: " + input.qualityDisposition : ""
  ].filter(Boolean).join("\n");
  const { rows: events } = await client.query(
    "INSERT INTO shipment_events(tenant_id,shipment_id,event_type,latitude,longitude,temperature_c,notes,evidence_url,actor_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",
    [
      tenantId,
      shipmentId,
      input.eventType,
      input.latitude ?? null,
      input.longitude ?? null,
      eventResult.temperatureC,
      eventNotes || null,
      input.evidenceUrl || null,
      userId
    ]
  );
  let status = row.status;
  if (input.eventType === "ready") status = "ready";
  if (input.eventType === "dispatched") status = "dispatched";
  if (input.eventType === "checkpoint") status = "in_transit";
  if (input.eventType === "delay" || input.eventType === "incident" || eventResult.coldChainExcursion) status = "incident";
  if (input.eventType === "delivered") status = "delivered";
  if (input.eventType === "cancelled") status = "cancelled";
  await client.query(
    "UPDATE shipments SET status=$1,dispatched_at=CASE WHEN $2='dispatched' AND dispatched_at IS NULL THEN now() ELSE dispatched_at END,delivered_at=CASE WHEN $2='delivered' THEN now() ELSE delivered_at END,updated_at=now() WHERE id=$3",
    [status, input.eventType, shipmentId]
  );
  let orderStatus = row.order_status;
  let inventoryReconciled = false;
  if (["dispatched", "checkpoint"].includes(input.eventType) && ["accepted", "confirmed"].includes(row.order_status)) {
    orderStatus = "in_transit";
    await client.query("UPDATE orders SET status='in_transit',updated_at=now() WHERE id=$1", [row.order_id]);
  }
  if (input.eventType === "cancelled") {
    if (["accepted", "confirmed"].includes(row.order_status)) {
      await client.query(
        "UPDATE offers SET reserved_quantity=GREATEST(0,reserved_quantity-$1),status='published',updated_at=now() WHERE id=$2",
        [row.order_quantity, row.offer_id]
      );
      await client.query(
        "UPDATE production_lots SET reserved_quantity=GREATEST(0,reserved_quantity-$1),status=CASE WHEN reserved_quantity-$1=0 THEN 'ready' ELSE 'partially_reserved' END,updated_at=now() WHERE id=$2",
        [row.order_quantity, row.production_lot_id]
      );
    }
    orderStatus = "cancelled";
    await client.query("UPDATE orders SET status='cancelled',updated_at=now() WHERE id=$1", [row.order_id]);
  }
  if (input.eventType === "delivered") {
    orderStatus = row.status === "incident" && input.qualityDisposition !== "accepted" ? "disputed" : "delivered";
    if (!["delivered", "cancelled"].includes(row.order_status)) {
      const quantity = Number(row.order_quantity);
      if (Number(row.available_quantity) < quantity || Number(row.lot_reserved) < quantity || Number(row.offer_reserved) < quantity) {
        throw new Error("Inventory reservation does not reconcile with the delivered order; delivery is recorded but inventory reconciliation must be reviewed.");
      }
      await client.query(
        "UPDATE production_lots SET available_quantity=available_quantity-$1,reserved_quantity=reserved_quantity-$1,status=CASE WHEN available_quantity-$1<=0 THEN 'sold' WHEN reserved_quantity-$1>0 THEN 'partially_reserved' ELSE 'ready' END,updated_at=now() WHERE id=$2",
        [quantity, row.production_lot_id]
      );
      await client.query(
        "UPDATE offers SET reserved_quantity=GREATEST(0,reserved_quantity-$1),status=CASE WHEN reserved_quantity-$1=0 THEN 'published' ELSE 'reserved' END,updated_at=now() WHERE id=$2",
        [quantity, row.offer_id]
      );
      inventoryReconciled = true;
    }
    await client.query("UPDATE orders SET status=$1,updated_at=now() WHERE id=$2", [orderStatus, row.order_id]);
  }
  const traceType = eventResult.coldChainExcursion ? "temperature_excursion" : input.eventType === "dispatched" ? "dispatched" : input.eventType === "delivered" ? "received" : null;
  if (traceType) {
    await client.query(
      "INSERT INTO traceability_events(tenant_id,production_lot_id,shipment_id,event_type,payload,actor_user_id) VALUES($1,$2,$3,$4,$5::jsonb,$6)",
      [
        tenantId,
        row.production_lot_id,
        shipmentId,
        traceType,
        JSON.stringify({
          eventType: input.eventType,
          temperatureC: eventResult.temperatureC,
          coldChainExcursion: eventResult.coldChainExcursion,
          qualityDisposition: input.qualityDisposition || null
        }),
        userId
      ]
    );
  }
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'shipment_event','shipment',$3,$4::jsonb)",
    [tenantId, userId, shipmentId, JSON.stringify({
      eventType: input.eventType,
      coldChainExcursion: eventResult.coldChainExcursion,
      qualityDisposition: input.qualityDisposition || null,
      orderStatus,
      inventoryReconciled
    })]
  );
  return { event: events[0], shipmentStatus: status, orderStatus, coldChainExcursion: eventResult.coldChainExcursion, inventoryReconciled };
}
async function createMarketObservation(client, input, tenantId) {
  const validated = validateMarketObservation(input);
  const { rows } = await client.query(
    "INSERT INTO market_observations(tenant_id,source_code,source_url,source_class,commodity,production_kind,market_name,state,observed_on,price_min_mxn,price_typical_mxn,price_max_mxn,unit,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *",
    [
      tenantId,
      String(input.sourceCode || "").trim(),
      String(input.sourceUrl || "").trim(),
      validated.sourceClass,
      String(input.commodity || "").trim(),
      input.productionKind,
      input.marketName || null,
      input.state || null,
      input.observedOn,
      validated.priceMinMxn,
      validated.priceTypicalMxn,
      validated.priceMaxMxn,
      input.unit,
      input.notes || null
    ]
  );
  return rows[0];
}
async function listMarketObservations(client, { commodity, limit: limit2 = 100 } = {}) {
  const values = [];
  let where = "";
  if (commodity) {
    values.push(commodity);
    where = "WHERE commodity=$1";
  }
  values.push(Math.max(1, Math.min(500, Number(limit2) || 100)));
  const { rows } = await client.query(
    "SELECT * FROM market_observations " + where + " ORDER BY observed_on DESC LIMIT $" + values.length,
    values
  );
  return rows;
}
async function listTraceability(client, lotId) {
  const { rows } = await client.query(
    "SELECT * FROM traceability_events WHERE production_lot_id=$1 ORDER BY occurred_at ASC",
    [lotId]
  );
  return rows;
}

// src/agri/orders.mjs
async function createOrder(client, input, tenantId) {
  const quantity = Number(input.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Order quantity must be positive.");
  const { rows } = await client.query(
    "SELECT o.*,l.unit,l.available_quantity,l.reserved_quantity AS lot_reserved FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id WHERE o.id=$1 AND o.status='published' FOR UPDATE OF o,l",
    [input.offerId]
  );
  const offer = rows[0];
  if (!offer) throw new Error("Published offer not found.");
  const remainingOffer = Number(offer.quantity) - Number(offer.reserved_quantity);
  const remainingLot = Number(offer.available_quantity) - Number(offer.lot_reserved);
  if (quantity > remainingOffer || quantity > remainingLot) throw new Error("Requested quantity exceeds verified available quantity.");
  const buyer = await client.query("SELECT id FROM buyers WHERE id=$1 AND verification_status='verified'", [input.buyerId]);
  if (!buyer.rows[0]) throw new Error("Buyer must be verified before placing an order.");
  const { rows: created } = await client.query(
    "INSERT INTO orders(tenant_id,offer_id,buyer_id,quantity,unit_price_mxn,delivery_due_at,commercial_terms) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING *",
    [
      tenantId,
      input.offerId,
      input.buyerId,
      quantity,
      offer.unit_price_mxn,
      input.deliveryDueAt || null,
      JSON.stringify(input.commercialTerms || {})
    ]
  );
  return created[0];
}
async function transitionOrder(client, orderId, nextStatus, tenantId, userId) {
  if (!["accepted", "confirmed", "cancelled"].includes(nextStatus)) throw new Error("Unsupported order transition.");
  const { rows } = await client.query(
    "SELECT o.*,f.production_lot_id,f.quantity AS offer_quantity,f.reserved_quantity AS offer_reserved,l.available_quantity,l.reserved_quantity AS lot_reserved FROM orders o JOIN offers f ON f.id=o.offer_id AND f.tenant_id=o.tenant_id JOIN production_lots l ON l.id=f.production_lot_id AND l.tenant_id=f.tenant_id WHERE o.id=$1 FOR UPDATE OF o,f,l",
    [orderId]
  );
  const row = rows[0];
  if (!row) return null;
  if (nextStatus === "accepted" || nextStatus === "confirmed") {
    if (!["requested", "accepted"].includes(row.status)) throw new Error("Order cannot be accepted from its current status.");
    if (row.status === "requested") {
      const remainingOffer = Number(row.offer_quantity) - Number(row.offer_reserved);
      const remainingLot = Number(row.available_quantity) - Number(row.lot_reserved);
      if (Number(row.quantity) > remainingOffer || Number(row.quantity) > remainingLot) throw new Error("Inventory changed; there is no longer enough available quantity.");
      await client.query("UPDATE offers SET reserved_quantity=reserved_quantity+$1,status=CASE WHEN reserved_quantity+$1>=quantity THEN 'reserved' ELSE status END,updated_at=now() WHERE id=$2", [row.quantity, row.offer_id]);
      await client.query("UPDATE production_lots SET reserved_quantity=reserved_quantity+$1,status='partially_reserved',updated_at=now() WHERE id=$2", [row.quantity, row.production_lot_id]);
    }
  } else if (nextStatus === "cancelled" && ["accepted", "confirmed"].includes(row.status)) {
    await client.query("UPDATE offers SET reserved_quantity=GREATEST(0,reserved_quantity-$1),status='published',updated_at=now() WHERE id=$2", [row.quantity, row.offer_id]);
    await client.query("UPDATE production_lots SET reserved_quantity=GREATEST(0,reserved_quantity-$1),status=CASE WHEN reserved_quantity-$1=0 THEN 'ready' ELSE 'partially_reserved' END,updated_at=now() WHERE id=$2", [row.quantity, row.production_lot_id]);
  } else if (nextStatus === "cancelled" && row.status === "requested") {
  } else {
    throw new Error("Order cannot transition from its current status.");
  }
  const updated = await client.query("UPDATE orders SET status=$1,updated_at=now() WHERE id=$2 RETURNING *", [nextStatus, orderId]);
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'order_status_changed','order',$3,$4::jsonb)",
    [tenantId, userId, orderId, JSON.stringify({ from: row.status, to: nextStatus })]
  );
  return updated.rows[0];
}

// src/agri/inegi.mjs
var INDICATORS = [
  ["INEGI_INPC", "INEGI_INPC_SERIES_ID", "INPC general"],
  ["INEGI_AGRO", "INEGI_AGRO_SERIES_ID", "Agropecuarios"],
  ["INEGI_FRUITS_VEGETABLES", "INEGI_FRUITS_VEGETABLES_SERIES_ID", "Frutas y verduras"],
  ["INEGI_LIVESTOCK", "INEGI_LIVESTOCK_SERIES_ID", "Pecuarios"]
];
function configuredInegiIndicators(env = process.env) {
  return INDICATORS.map(([code, key, label]) => ({
    code,
    label,
    indicatorId: env[key] || null,
    status: env.INEGI_API_TOKEN && env[key] ? "configured" : "not_configured"
  }));
}
async function fetchSeries(indicatorId, token) {
  const url = "https://www.inegi.org.mx/app/api/indicadores/desarrolladores/jsonxml/INDICATOR/" + encodeURIComponent(indicatorId) + "/es/00/true/BISE/2.0/" + encodeURIComponent(token) + "?type=json";
  const response = await fetch(url, { signal: AbortSignal.timeout(8e3) });
  if (!response.ok) throw new Error("INEGI API responded with HTTP " + response.status);
  const payload = await response.json();
  const series = payload?.Series?.[0];
  const observation = series?.OBSERVATIONS?.at(-1);
  if (!series || !observation || observation.OBS_VALUE === void 0) throw new Error("INEGI returned no observation for the configured series.");
  const value = Number(observation.OBS_VALUE);
  if (!Number.isFinite(value)) throw new Error("INEGI returned a non-numeric observation.");
  return {
    indicatorId: String(indicatorId),
    indicatorName: series.INDICADOR || String(indicatorId),
    value,
    period: String(observation.TIME_PERIOD || ""),
    unit: String(series.UNIT || "unknown"),
    lastUpdate: String(series.LASTUPDATE || ""),
    geography: String(observation.COBER_GEO || "00")
  };
}
async function fetchConfiguredInegi(env = process.env) {
  const token = env.INEGI_API_TOKEN;
  const configured = configuredInegiIndicators(env);
  if (!token) return configured.map((item) => ({ ...item, status: "not_configured", reason: "INEGI_API_TOKEN is missing." }));
  return Promise.all(configured.map(async (item) => {
    if (!item.indicatorId) return { ...item, status: "not_configured", reason: "Verified INEGI indicator ID is missing." };
    try {
      const series = await fetchSeries(item.indicatorId, token);
      return { ...item, status: "connected", series, sourceUrl: "https://inegi.org.mx/servicios/api-indicadores/" };
    } catch (error) {
      return { ...item, status: "error", reason: error.message };
    }
  }));
}

// src/agri/accounting-connector.mjs
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
function isoDate(value) {
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) throw new Error("A valid accounting date is required.");
    return value.toISOString().slice(0, 10);
  }
  const raw = String(value ?? "").trim();
  if (raw.length === 10 && raw[4] === "-" && raw[7] === "-" && [...raw].every((ch, i) => [4, 7].includes(i) || /[0-9]/.test(ch))) {
    const parsedDate = /* @__PURE__ */ new Date(raw + "T00:00:00.000Z");
    if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== raw) throw new Error("A valid accounting date is required.");
    return raw;
  }
  const parsed = new Date(raw);
  if (!Number.isFinite(parsed.getTime())) throw new Error("A valid accounting date is required.");
  return parsed.toISOString().slice(0, 10);
}
function encryptionKey(value = process.env.ACCOUNTING_CONNECTOR_ENCRYPTION_KEY) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("ACCOUNTING_CONNECTOR_ENCRYPTION_KEY is not configured.");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32 || key.toString("base64").replace(/=+$/, "") !== raw.replace(/=+$/, "")) {
    throw new Error("ACCOUNTING_CONNECTOR_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  }
  return key;
}
function encryptAccountingToken(token, keyValue = process.env.ACCOUNTING_CONNECTOR_ENCRYPTION_KEY) {
  const value = String(token || "").trim();
  if (!/^[a-f0-9]{64}$/i.test(value)) throw new Error("Accountant integration token must be 64 hexadecimal characters.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(keyValue), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return { ciphertext, nonce: iv, authTag: cipher.getAuthTag() };
}
function decryptAccountingToken(record, keyValue = process.env.ACCOUNTING_CONNECTOR_ENCRYPTION_KEY) {
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(keyValue), Buffer.from(record.token_nonce));
  decipher.setAuthTag(Buffer.from(record.token_auth_tag));
  return Buffer.concat([decipher.update(Buffer.from(record.token_ciphertext)), decipher.final()]).toString("utf8");
}
function accountantEventsUrl(baseUrl = process.env.ACCOUNTANT_API_BASE_URL) {
  if (!baseUrl) throw new Error("ACCOUNTANT_API_BASE_URL is not configured.");
  const url = new URL(baseUrl);
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/" || url.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && local && url.protocol === "http:")) {
    throw new Error("ACCOUNTANT_API_BASE_URL must be an HTTPS origin (HTTP localhost is development-only).");
  }
  return new URL("/api/v1/integrations/nodaltra-agro/events", url.origin).toString();
}
function accountantStatusUrl(sourceTenantId, baseUrl = process.env.ACCOUNTANT_API_BASE_URL) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(sourceTenantId))) {
    throw new Error("A valid Agro tenant UUID is required for connection verification.");
  }
  const eventsUrl = accountantEventsUrl(baseUrl);
  const url = new URL(eventsUrl);
  url.pathname = "/api/v1/integrations/nodaltra-agro/status";
  url.searchParams.set("sourceTenantId", sourceTenantId);
  return url.toString();
}
async function enqueueAccountingEvent(client, input, tenantId) {
  const amount = Number(input.amountMxn);
  const transactionDate = isoDate(input.transactionDate ?? input.occurredAt);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (!input.sourceEventKey || !input.sourceType || !input.sourceRecordId || !input.eventType || !input.description || !input.occurredAt) throw new Error("Accounting outbox event is missing its source identity.");
  const metadata = input.metadata && typeof input.metadata === "object" && !Array.isArray(input.metadata) ? input.metadata : {};
  const { rows } = await client.query(
    "INSERT INTO accounting_export_outbox(tenant_id,source_event_key,source_type,source_record_id,event_type,occurred_at,description,transaction_date,currency_code,amount_mxn,metadata) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'MXN',$9,$10::jsonb) ON CONFLICT(tenant_id,source_event_key) DO NOTHING RETURNING id",
    [
      tenantId,
      input.sourceEventKey,
      input.sourceType,
      input.sourceRecordId,
      input.eventType,
      input.occurredAt,
      input.description,
      transactionDate,
      amount,
      JSON.stringify(metadata)
    ]
  );
  return rows[0]?.id || null;
}
async function getAccountingConnectionStatus(client, tenantId) {
  const connection = await client.query(
    "SELECT accountant_organization_id,accountant_legal_entity_id,status,created_at,updated_at,last_sync_at FROM accounting_connector_connections WHERE tenant_id=$1",
    [tenantId]
  );
  const pending = await client.query(
    "SELECT COUNT(*) FILTER (WHERE status IN ('pending','failed'))::int AS pending,COUNT(*) FILTER (WHERE status='delivered')::int AS delivered,COUNT(*) FILTER (WHERE status='failed')::int AS failed FROM accounting_export_outbox WHERE tenant_id=$1",
    [tenantId]
  );
  return {
    connected: Boolean(connection.rows[0] && connection.rows[0].status === "active"),
    connection: connection.rows[0] || null,
    queue: pending.rows[0] || { pending: 0, delivered: 0, failed: 0 }
  };
}
async function upsertAccountingConnection(client, tenantId, input) {
  const organizationId = String(input.accountantOrganizationId || "").trim();
  const legalEntityId = String(input.accountantLegalEntityId || "").trim();
  const encrypted = encryptAccountingToken(input.integrationToken);
  const { rows } = await client.query(
    "INSERT INTO accounting_connector_connections(tenant_id,accountant_organization_id,accountant_legal_entity_id,token_ciphertext,token_nonce,token_auth_tag,status) VALUES($1,$2,$3,$4,$5,$6,'active') ON CONFLICT(tenant_id) DO UPDATE SET accountant_organization_id=EXCLUDED.accountant_organization_id,accountant_legal_entity_id=EXCLUDED.accountant_legal_entity_id,token_ciphertext=EXCLUDED.token_ciphertext,token_nonce=EXCLUDED.token_nonce,token_auth_tag=EXCLUDED.token_auth_tag,status='active',updated_at=now(),last_sync_at=NULL RETURNING accountant_organization_id,accountant_legal_entity_id,status,created_at,updated_at",
    [tenantId, organizationId, legalEntityId, encrypted.ciphertext, encrypted.nonce, encrypted.authTag]
  );
  return rows[0];
}
async function revokeAccountingConnection(client, tenantId) {
  const { rows } = await client.query(
    "UPDATE accounting_connector_connections SET status='revoked',token_ciphertext=NULL,token_nonce=NULL,token_auth_tag=NULL,updated_at=now() WHERE tenant_id=$1 RETURNING tenant_id,status,updated_at",
    [tenantId]
  );
  return rows[0] || null;
}
async function syncAccountingOutbox(client, tenantId) {
  const connection = await client.query(
    "SELECT * FROM accounting_connector_connections WHERE tenant_id=$1 AND status='active' FOR UPDATE",
    [tenantId]
  );
  if (!connection.rows[0]) throw new Error("No active Accountant connection is configured for this Agro tenant.");
  const accountantUrl = accountantEventsUrl();
  const bearer = decryptAccountingToken(connection.rows[0]);
  const pending = await client.query(
    "SELECT * FROM accounting_export_outbox WHERE tenant_id=$1 AND status IN ('pending','failed') AND attempt_count<12 ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 10",
    [tenantId]
  );
  const result = { attempted: pending.rows.length, delivered: 0, failed: 0, duplicates: 0 };
  for (const event of pending.rows) {
    await client.query(
      "UPDATE accounting_export_outbox SET attempt_count=attempt_count+1,last_attempt_at=now(),updated_at=now() WHERE id=$1 AND tenant_id=$2",
      [event.id, tenantId]
    );
    try {
      const response = await fetch(accountantUrl, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(1e4),
        headers: { "Authorization": "Bearer " + bearer, "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceTenantId: tenantId,
          externalEventId: event.id,
          eventType: event.event_type,
          occurredAt: new Date(event.occurred_at).toISOString(),
          description: event.description,
          transaction: { date: String(event.transaction_date).slice(0, 10), currencyCode: "MXN", amountMxn: String(event.amount_mxn) },
          metadata: event.metadata
        })
      });
      if (!response.ok) throw new Error("Accountant HTTP " + response.status);
      const body = await response.json();
      if (body?.accepted !== true) throw new Error("Accountant did not acknowledge the financial event.");
      await client.query(
        "UPDATE accounting_export_outbox SET status='delivered',delivered_at=now(),last_error=NULL,accountant_inbox_event_id=$1,accountant_economic_event_id=$2,accountant_transaction_id=$3,updated_at=now() WHERE id=$4 AND tenant_id=$5",
        [body.inboxEventId || null, body.economicEventId || null, body.transactionId || null, event.id, tenantId]
      );
      result.delivered++;
      if (body.duplicate === true) result.duplicates++;
    } catch (error) {
      const message = String(error?.message || "Delivery failed").slice(0, 240);
      await client.query(
        "UPDATE accounting_export_outbox SET status='failed',last_error=$1,updated_at=now() WHERE id=$2 AND tenant_id=$3",
        [message, event.id, tenantId]
      );
      result.failed++;
    }
  }
  await client.query("UPDATE accounting_connector_connections SET last_sync_at=now(),updated_at=now() WHERE tenant_id=$1", [tenantId]);
  return result;
}

// src/agri/marketplace.mjs
var writableRoles = /* @__PURE__ */ new Set(["owner", "admin", "operator"]);
var uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function requireWriter(role) {
  if (!writableRoles.has(role)) throw new Error("Insufficient tenant role.");
}
function requiredId(value, name) {
  const id = String(value ?? "").trim();
  if (!uuidPattern.test(id)) throw new Error(name + " must be a valid UUID.");
  return id;
}
function positive(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error(name + " must be a positive finite number.");
  return number;
}
function nonNegative2(value, name, fallback = 0) {
  const number = value === void 0 || value === null || value === "" ? fallback : Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(name + " must be a finite non-negative number.");
  return number;
}
function money(value, name, fallback = 0) {
  return Math.round(nonNegative2(value, name, fallback) * 100) / 100;
}
function limit(value, fallback = 100, maximum = 250) {
  const parsed = Number.parseInt(value ?? fallback, 10);
  return Number.isInteger(parsed) ? Math.min(maximum, Math.max(1, parsed)) : fallback;
}
function convertQuantity(quantity, fromUnit, toUnit) {
  if (fromUnit === toUnit) return Number(quantity);
  if (fromUnit === "kg" && toUnit === "ton") return Number(quantity) / 1e3;
  if (fromUnit === "ton" && toUnit === "kg") return Number(quantity) * 1e3;
  return null;
}
function jsonValue(value, name) {
  if (value === void 0 || value === null) return "{}";
  if (typeof value !== "object" || Array.isArray(value)) throw new Error(name + " must be an object.");
  const encoded = JSON.stringify(value);
  if (encoded.length > 12e3) throw new Error(name + " exceeds the maximum size.");
  return encoded;
}
function ensureDifferentTenants(seller, buyer) {
  if (!seller || !buyer || seller === buyer) throw new Error("Marketplace orders require two different verified workspaces.");
}
async function refreshPublicOffer(client, tenantId, offerId) {
  await client.query(
    "UPDATE public_marketplace_offers p SET quantity=o.quantity, available_quantity=GREATEST(0,LEAST(o.quantity-o.reserved_quantity,l.available_quantity-l.reserved_quantity)), updated_at=now() FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id WHERE p.tenant_id=$1 AND p.offer_id=$2 AND o.tenant_id=p.tenant_id AND o.id=p.offer_id AND l.id=p.production_lot_id",
    [tenantId, offerId]
  );
}
async function refreshPublicDemand(client, tenantId, requirementId) {
  await client.query(
    "UPDATE public_marketplace_demands d SET quantity=CASE WHEN r.quantity-r.reserved_quantity-r.fulfilled_quantity>0 THEN r.quantity-r.reserved_quantity-r.fulfilled_quantity ELSE d.quantity END, publication_status=CASE WHEN r.quantity-r.reserved_quantity-r.fulfilled_quantity<=0 THEN 'paused' ELSE d.publication_status END, updated_at=now() FROM buyer_requirements r WHERE d.tenant_id=$1 AND d.requirement_id=$2 AND r.tenant_id=d.tenant_id AND r.id=d.requirement_id",
    [tenantId, requirementId]
  );
}
async function appendOrderEvent(client, order, eventType, actorUserId, payload = {}) {
  const { rows } = await client.query(
    "INSERT INTO marketplace_order_events(marketplace_order_id,seller_tenant_id,buyer_tenant_id,event_type,payload,actor_user_id) VALUES($1,$2,$3,$4,$5::jsonb,$6) RETURNING *",
    [order.id, order.seller_tenant_id, order.buyer_tenant_id, eventType, JSON.stringify(payload), actorUserId || null]
  );
  return rows[0];
}
async function reserveSellerInventory(client, order) {
  const offer = await client.query(
    "SELECT id,quantity,reserved_quantity FROM offers WHERE id=$1 AND tenant_id=$2 FOR UPDATE",
    [order.seller_offer_id, order.seller_tenant_id]
  );
  const lot = await client.query(
    "SELECT id,available_quantity,reserved_quantity FROM production_lots WHERE id=$1 AND tenant_id=$2 FOR UPDATE",
    [order.seller_lot_id, order.seller_tenant_id]
  );
  if (!offer.rows[0] || !lot.rows[0]) throw new Error("Seller offer or production lot is no longer available.");
  const offerReserve = await client.query(
    "UPDATE offers SET reserved_quantity=reserved_quantity+$3,updated_at=now() WHERE id=$1 AND tenant_id=$2 AND quantity-reserved_quantity >= $3 RETURNING id",
    [order.seller_offer_id, order.seller_tenant_id, order.quantity]
  );
  if (!offerReserve.rowCount) throw new Error("Seller offer no longer has enough unreserved quantity.");
  const lotReserve = await client.query(
    "UPDATE production_lots SET reserved_quantity=reserved_quantity+$3,updated_at=now() WHERE id=$1 AND tenant_id=$2 AND available_quantity-reserved_quantity >= $3 RETURNING id",
    [order.seller_lot_id, order.seller_tenant_id, order.quantity]
  );
  if (!lotReserve.rowCount) throw new Error("Physical inventory no longer covers this order.");
  await refreshPublicOffer(client, order.seller_tenant_id, order.seller_offer_id);
}
async function releaseSellerInventory(client, order) {
  const offer = await client.query(
    "UPDATE offers SET reserved_quantity=reserved_quantity-$3,updated_at=now() WHERE id=$1 AND tenant_id=$2 AND reserved_quantity >= $3 RETURNING id",
    [order.seller_offer_id, order.seller_tenant_id, order.quantity]
  );
  const lot = await client.query(
    "UPDATE production_lots SET reserved_quantity=reserved_quantity-$3,updated_at=now() WHERE id=$1 AND tenant_id=$2 AND reserved_quantity >= $3 RETURNING id",
    [order.seller_lot_id, order.seller_tenant_id, order.quantity]
  );
  if (!offer.rowCount || !lot.rowCount) throw new Error("The seller inventory reservation could not be reconciled safely.");
  await refreshPublicOffer(client, order.seller_tenant_id, order.seller_offer_id);
}
async function adjustBuyerRequirement(client, order, direction) {
  if (!order.buyer_requirement_id) return null;
  const req = await client.query(
    "SELECT id,unit,quantity,reserved_quantity,fulfilled_quantity FROM buyer_requirements WHERE id=$1 AND tenant_id=$2 AND buyer_id=$3 FOR UPDATE",
    [order.buyer_requirement_id, order.buyer_tenant_id, order.buyer_id]
  );
  if (!req.rows[0]) throw new Error("Buyer requirement is no longer accessible.");
  const row = req.rows[0];
  const amount = convertQuantity(Number(order.quantity), order.unit, row.unit);
  if (amount === null) throw new Error("Buyer requirement unit cannot be reconciled to the order unit.");
  let updated;
  if (direction === "release") {
    updated = await client.query(
      "UPDATE buyer_requirements SET reserved_quantity=reserved_quantity-$2 WHERE id=$1 AND tenant_id=$3 AND reserved_quantity >= $2 RETURNING id",
      [row.id, amount, order.buyer_tenant_id]
    );
  } else if (direction === "fulfill") {
    updated = await client.query(
      "UPDATE buyer_requirements SET reserved_quantity=reserved_quantity-$2,fulfilled_quantity=fulfilled_quantity+$2,status=CASE WHEN fulfilled_quantity+$2 >= quantity THEN 'fulfilled' ELSE status END WHERE id=$1 AND tenant_id=$3 AND reserved_quantity >= $2 AND fulfilled_quantity+$2 <= quantity RETURNING id",
      [row.id, amount, order.buyer_tenant_id]
    );
  } else {
    throw new Error("Unsupported buyer requirement adjustment.");
  }
  if (!updated.rowCount) throw new Error("Buyer demand reservation is inconsistent; no quantity was released or fulfilled.");
  await refreshPublicDemand(client, order.buyer_tenant_id, row.id);
  return row.id;
}
async function publishMarketplaceOffer(client, offerId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(offerId, "offerId");
  const result = await client.query(
    "SELECT o.id AS offer_id,o.quantity,o.reserved_quantity,o.unit_price_mxn,o.minimum_quality,o.available_from,o.available_until,o.delivery_terms,l.id AS lot_id,l.commodity,l.production_kind,l.unit,l.available_quantity,l.reserved_quantity AS lot_reserved,l.quality_grade,p.display_name AS producer_display_name,COALESCE(ps.state,p.state) AS state,COALESCE(ps.municipality,p.municipality) AS municipality FROM offers o JOIN production_lots l ON l.id=o.production_lot_id AND l.tenant_id=o.tenant_id JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id LEFT JOIN production_sites ps ON ps.id=l.site_id AND ps.tenant_id=l.tenant_id WHERE o.id=$1 AND o.tenant_id=$2 AND o.status IN ('published','reserved') AND p.verification_status='verified' FOR UPDATE OF o,l",
    [id, tenantId]
  );
  const row = result.rows[0];
  if (!row) throw new Error("Only a published offer belonging to a verified producer can enter the B2B marketplace.");
  const available = Math.max(0, Math.min(
    Number(row.quantity) - Number(row.reserved_quantity),
    Number(row.available_quantity) - Number(row.lot_reserved)
  ));
  if (available <= 0) throw new Error("The offer has no unreserved physical quantity to publish.");
  const { rows } = await client.query(
    "INSERT INTO public_marketplace_offers(tenant_id,offer_id,production_lot_id,producer_display_name,commodity,production_kind,quantity,available_quantity,unit,unit_price_mxn,minimum_quality,quality_grade,state,municipality,available_from,available_until,delivery_terms,publication_status,published_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'published',now()) ON CONFLICT(tenant_id,offer_id) DO UPDATE SET production_lot_id=EXCLUDED.production_lot_id,producer_display_name=EXCLUDED.producer_display_name,commodity=EXCLUDED.commodity,production_kind=EXCLUDED.production_kind,quantity=EXCLUDED.quantity,available_quantity=EXCLUDED.available_quantity,unit=EXCLUDED.unit,unit_price_mxn=EXCLUDED.unit_price_mxn,minimum_quality=EXCLUDED.minimum_quality,quality_grade=EXCLUDED.quality_grade,state=EXCLUDED.state,municipality=EXCLUDED.municipality,available_from=EXCLUDED.available_from,available_until=EXCLUDED.available_until,delivery_terms=EXCLUDED.delivery_terms,publication_status='published',published_at=now(),updated_at=now() RETURNING *",
    [
      tenantId,
      row.offer_id,
      row.lot_id,
      row.producer_display_name,
      row.commodity,
      row.production_kind,
      row.quantity,
      available,
      row.unit,
      row.unit_price_mxn,
      row.minimum_quality,
      row.quality_grade,
      row.state,
      row.municipality,
      row.available_from,
      row.available_until,
      row.delivery_terms
    ]
  );
  return rows[0];
}
async function withdrawMarketplaceOffer(client, publicOfferId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(publicOfferId, "publicOfferId");
  const { rows } = await client.query(
    "UPDATE public_marketplace_offers SET publication_status='withdrawn',updated_at=now() WHERE id=$1 AND tenant_id=$2 RETURNING *",
    [id, tenantId]
  );
  if (!rows[0]) throw new Error("Marketplace offer not found in this tenant.");
  return rows[0];
}
async function publishMarketplaceDemand(client, requirementId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(requirementId, "requirementId");
  const result = await client.query(
    "SELECT r.*,b.display_name AS buyer_display_name,b.buyer_type FROM buyer_requirements r JOIN buyers b ON b.id=r.buyer_id AND b.tenant_id=r.tenant_id WHERE r.id=$1 AND r.tenant_id=$2 AND r.status='open' AND b.verification_status='verified' FOR UPDATE OF r",
    [id, tenantId]
  );
  const row = result.rows[0];
  if (!row) throw new Error("Only an open requirement belonging to a verified buyer can be published.");
  const freeQuantity = Number(row.quantity) - Number(row.reserved_quantity) - Number(row.fulfilled_quantity);
  if (freeQuantity <= 0) throw new Error("The buyer requirement has no unreserved quantity to publish.");
  const { rows } = await client.query(
    "INSERT INTO public_marketplace_demands(tenant_id,requirement_id,buyer_display_name,buyer_type,commodity,production_kind,quantity,unit,minimum_quality,target_price_mxn,needed_from,needed_until,destination_state,destination_municipality,publication_status,published_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'published',now()) ON CONFLICT(tenant_id,requirement_id) DO UPDATE SET buyer_display_name=EXCLUDED.buyer_display_name,buyer_type=EXCLUDED.buyer_type,commodity=EXCLUDED.commodity,production_kind=EXCLUDED.production_kind,quantity=EXCLUDED.quantity,unit=EXCLUDED.unit,minimum_quality=EXCLUDED.minimum_quality,target_price_mxn=EXCLUDED.target_price_mxn,needed_from=EXCLUDED.needed_from,needed_until=EXCLUDED.needed_until,destination_state=EXCLUDED.destination_state,destination_municipality=EXCLUDED.destination_municipality,publication_status='published',published_at=now(),updated_at=now() RETURNING *",
    [
      tenantId,
      row.id,
      row.buyer_display_name,
      row.buyer_type,
      row.commodity,
      row.production_kind,
      freeQuantity,
      row.unit,
      row.minimum_quality,
      row.target_price_mxn,
      row.needed_from,
      row.needed_until,
      row.destination_state,
      row.destination_municipality
    ]
  );
  return rows[0];
}
async function withdrawMarketplaceDemand(client, publicDemandId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(publicDemandId, "publicDemandId");
  const { rows } = await client.query(
    "UPDATE public_marketplace_demands SET publication_status='withdrawn',updated_at=now() WHERE id=$1 AND tenant_id=$2 RETURNING *",
    [id, tenantId]
  );
  if (!rows[0]) throw new Error("Marketplace demand not found in this tenant.");
  return rows[0];
}
async function listMarketplaceOffers(client, filters = {}) {
  const { rows } = await client.query(
    "SELECT id,(tenant_id=nodaltra_current_tenant_id()) AS is_own,producer_display_name,commodity,production_kind,quantity,available_quantity,unit,unit_price_mxn,minimum_quality,quality_grade,state,municipality,available_from,available_until,delivery_terms,published_at FROM public_marketplace_offers WHERE publication_status='published' AND available_quantity>0 AND ($1::text IS NULL OR commodity ILIKE '%'||$1||'%') AND ($2::text IS NULL OR production_kind=$2) AND ($3::text IS NULL OR state ILIKE '%'||$3||'%') ORDER BY published_at DESC LIMIT $4",
    [filters.commodity || null, filters.productionKind || null, filters.state || null, limit(filters.limit)]
  );
  return rows;
}
async function listMarketplaceDemands(client, filters = {}) {
  const { rows } = await client.query(
    "SELECT id,(tenant_id=nodaltra_current_tenant_id()) AS is_own,buyer_display_name,buyer_type,commodity,production_kind,quantity,unit,minimum_quality,target_price_mxn,needed_from,needed_until,destination_state,destination_municipality,published_at FROM public_marketplace_demands WHERE publication_status='published' AND ($1::text IS NULL OR commodity ILIKE '%'||$1||'%') AND ($2::text IS NULL OR production_kind=$2) AND ($3::text IS NULL OR destination_state ILIKE '%'||$3||'%') ORDER BY published_at DESC LIMIT $4",
    [filters.commodity || null, filters.productionKind || null, filters.state || null, limit(filters.limit)]
  );
  return rows;
}
async function listMarketplaceMatches(client, tenantId) {
  const [offerResult, ownDemandResult, externalDemandResult] = await Promise.all([
    client.query(
      "SELECT p.id,p.tenant_id,p.offer_id,p.production_lot_id,p.producer_display_name,p.commodity,p.production_kind,p.unit,p.available_quantity,p.quality_grade,p.unit_price_mxn,p.state,p.municipality,p.available_from,p.available_until FROM public_marketplace_offers p WHERE p.publication_status='published' AND p.available_quantity>0"
    ),
    client.query(
      "SELECT d.id AS public_demand_id,d.tenant_id,d.requirement_id,r.id AS internal_requirement_id,r.buyer_id,b.display_name AS buyer_name,d.commodity,d.production_kind,d.unit,(r.quantity-r.reserved_quantity-r.fulfilled_quantity) AS quantity,d.minimum_quality,d.target_price_mxn,d.needed_from,d.needed_until,d.destination_state,d.destination_municipality FROM public_marketplace_demands d JOIN buyer_requirements r ON r.id=d.requirement_id AND r.tenant_id=d.tenant_id JOIN buyers b ON b.id=r.buyer_id AND b.tenant_id=r.tenant_id WHERE d.tenant_id=$1 AND d.publication_status='published' AND r.status='open' AND b.verification_status='verified' AND r.quantity-r.reserved_quantity-r.fulfilled_quantity>0",
      [tenantId]
    ),
    client.query(
      "SELECT id AS public_demand_id,tenant_id,buyer_display_name AS buyer_name,commodity,production_kind,quantity,unit,minimum_quality,target_price_mxn,needed_from,needed_until,destination_state,destination_municipality FROM public_marketplace_demands WHERE tenant_id<>$1 AND publication_status='published' AND quantity>0",
      [tenantId]
    )
  ]);
  const offerRows = offerResult.rows.map((row) => ({
    ...row,
    id: row.offer_id,
    offerId: row.offer_id,
    publicOfferId: row.id,
    sellerTenantId: row.tenant_id,
    availableQuantity: Number(row.available_quantity),
    qualityGrade: row.quality_grade,
    unitPriceMxn: Number(row.unit_price_mxn),
    availableFrom: row.available_from,
    availableUntil: row.available_until
  }));
  const ownDemandRows = ownDemandResult.rows.map((row) => ({
    ...row,
    id: row.internal_requirement_id,
    buyerId: row.buyer_id,
    buyerName: row.buyer_name,
    publicDemandId: row.public_demand_id,
    requirementId: row.requirement_id,
    destinationState: row.destination_state,
    neededFrom: row.needed_from,
    neededUntil: row.needed_until,
    quantity: Number(row.quantity),
    targetPriceMxn: row.target_price_mxn === null ? null : Number(row.target_price_mxn),
    minimumQuality: row.minimum_quality
  }));
  const buyerMatches = matchSupplyToDemand(
    offerRows.filter((row) => row.sellerTenantId !== tenantId),
    ownDemandRows
  );
  const sellerDemandRows = externalDemandResult.rows.map((row) => ({
    ...row,
    id: row.public_demand_id,
    buyerId: null,
    buyerName: row.buyer_name,
    publicDemandId: row.public_demand_id,
    requirementId: null,
    destinationState: row.destination_state,
    neededFrom: row.needed_from,
    neededUntil: row.needed_until,
    quantity: Number(row.quantity),
    targetPriceMxn: row.target_price_mxn === null ? null : Number(row.target_price_mxn),
    minimumQuality: row.minimum_quality
  }));
  const ownOffers = offerRows.filter((row) => row.sellerTenantId === tenantId);
  const sellerMatches = matchSupplyToDemand(ownOffers, sellerDemandRows);
  const offerById = new Map(offerResult.rows.map((row) => [row.offer_id, row]));
  const demandById = new Map(externalDemandResult.rows.map((row) => [row.public_demand_id, row]));
  return {
    buyerSide: buyerMatches.map((match) => {
      const offer = offerById.get(match.offerId);
      return {
        publicOfferId: offer?.id,
        buyerId: match.buyerId,
        requirementId: match.requirementId,
        commodity: offer?.commodity,
        productionKind: offer?.production_kind,
        producerDisplayName: offer?.producer_display_name,
        municipality: offer?.municipality,
        state: offer?.state,
        requestedQuantity: match.requestedQuantity,
        unit: match.unit,
        unitPriceMxn: match.unitPriceMxn,
        unitPriceInRequirementUnitMxn: match.unitPriceInRequirementUnitMxn,
        priceCheckRequired: match.priceCheckRequired,
        locationMatch: match.locationMatch,
        matchScore: match.matchScore
      };
    }),
    sellerSide: sellerMatches.map((match) => {
      const demand = demandById.get(match.publicDemandId);
      const offer = offerById.get(match.offerId);
      return {
        publicOfferId: offer?.id,
        publicDemandId: demand?.public_demand_id,
        buyerName: demand?.buyer_name,
        commodity: offer?.commodity,
        productionKind: offer?.production_kind,
        producerDisplayName: offer?.producer_display_name,
        municipality: offer?.municipality,
        state: offer?.state,
        requestedQuantity: match.requestedQuantity,
        unit: match.unit,
        unitPriceMxn: match.unitPriceMxn,
        unitPriceInRequirementUnitMxn: match.unitPriceInRequirementUnitMxn,
        priceCheckRequired: match.priceCheckRequired,
        locationMatch: match.locationMatch,
        matchScore: match.matchScore
      };
    })
  };
}
async function createMarketplaceOrder(client, input, buyerTenantId, userId, role) {
  requireWriter(role);
  const publicOfferId = requiredId(input.publicOfferId, "publicOfferId");
  const quantity = positive(input.quantity, "quantity");
  const listingResult = await client.query(
    "SELECT * FROM public_marketplace_offers WHERE id=$1 AND publication_status='published' AND available_quantity >= $2 LIMIT 1",
    [publicOfferId, quantity]
  );
  const listing = listingResult.rows[0];
  if (!listing) throw new Error("Published seller offer is unavailable or has insufficient visible quantity.");
  ensureDifferentTenants(listing.tenant_id, buyerTenantId);
  const requirementId = input.buyerRequirementId ? requiredId(input.buyerRequirementId, "buyerRequirementId") : null;
  let requirement = null;
  if (requirementId) {
    const result = await client.query(
      "SELECT * FROM buyer_requirements WHERE id=$1 AND tenant_id=$2 FOR UPDATE",
      [requirementId, buyerTenantId]
    );
    requirement = result.rows[0];
    if (!requirement || requirement.status !== "open") throw new Error("An open buyer requirement in this workspace is required.");
    if (requirement.commodity.toLocaleLowerCase("es-MX") !== listing.commodity.toLocaleLowerCase("es-MX") || requirement.production_kind !== listing.production_kind) throw new Error("Buyer requirement does not match the seller offer.");
    const requirementQuantity = convertQuantity(quantity, listing.unit, requirement.unit);
    if (requirementQuantity === null) throw new Error("Only identical units or kg/ton conversion are supported.");
    if (Number(requirement.quantity) - Number(requirement.reserved_quantity) - Number(requirement.fulfilled_quantity) < requirementQuantity) {
      throw new Error("Buyer requirement no longer has enough unreserved quantity.");
    }
    if (requirement.minimum_quality && (!listing.quality_grade || Number(listing.quality_grade) < Number(requirement.minimum_quality))) {
      throw new Error("Seller offer does not provide the buyer's required quality evidence.");
    }
    const reserve = await client.query(
      "UPDATE buyer_requirements SET reserved_quantity=reserved_quantity+$2 WHERE id=$1 AND tenant_id=$3 AND status='open' AND quantity-reserved_quantity-fulfilled_quantity >= $2 RETURNING id",
      [requirement.id, requirementQuantity, buyerTenantId]
    );
    if (!reserve.rowCount) throw new Error("Buyer requirement was reserved by another order; refresh and retry.");
  }
  const buyerId = requirement?.buyer_id || requiredId(input.buyerId, "buyerId");
  const buyerResult = await client.query(
    "SELECT id,display_name,verification_status FROM buyers WHERE id=$1 AND tenant_id=$2",
    [buyerId, buyerTenantId]
  );
  const buyer = buyerResult.rows[0];
  if (!buyer || buyer.verification_status !== "verified") throw new Error("A verified buyer record in this workspace is required.");
  if (requirement && requirement.buyer_id !== buyer.id) throw new Error("Buyer requirement belongs to another buyer.");
  if (Number(listing.available_quantity) < quantity) throw new Error("Seller offer no longer has enough visible quantity.");
  const sellerTenantId = listing.tenant_id;
  const deliveryDueAt = input.deliveryDueAt || listing.available_until || null;
  const terms = jsonValue(input.commercialTerms, "commercialTerms");
  const { rows } = await client.query(
    "INSERT INTO marketplace_orders(seller_tenant_id,buyer_tenant_id,seller_offer_id,seller_lot_id,buyer_id,buyer_requirement_id,seller_display_name,buyer_display_name,commodity,production_kind,quantity,unit,unit_price_mxn,status,delivery_due_at,commercial_terms) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'requested',$14,$15::jsonb) RETURNING *",
    [
      sellerTenantId,
      buyerTenantId,
      listing.offer_id,
      listing.production_lot_id,
      buyer.id,
      requirement?.id || null,
      listing.producer_display_name,
      buyer.display_name,
      listing.commodity,
      listing.production_kind,
      quantity,
      listing.unit,
      listing.unit_price_mxn,
      deliveryDueAt,
      terms
    ]
  );
  await appendOrderEvent(client, rows[0], "requested", userId, {
    quantity,
    unit: listing.unit,
    unitPriceMxn: Number(listing.unit_price_mxn),
    publicOfferId: listing.id
  });
  if (requirement) await refreshPublicDemand(client, buyerTenantId, requirement.id);
  return rows[0];
}
async function listMarketplaceOrders(client, tenantId, filters = {}) {
  const { rows } = await client.query(
    "SELECT o.id,o.seller_display_name,o.buyer_display_name,o.commodity,o.production_kind,o.quantity,o.unit,o.unit_price_mxn,o.status,o.delivery_due_at,o.buyer_confirmed_at,o.inventory_reconciled_at,o.cancellation_initiated_by,o.cancellation_acknowledged_at,o.created_at,(o.seller_tenant_id=$1) AS is_seller,(o.buyer_tenant_id=$1) AS is_buyer,(SELECT jsonb_build_object('id',s.id,'status',s.status,'carrierName',s.carrier_name,'estimatedArrivalAt',s.estimated_arrival_at,'dispatchedAt',s.dispatched_at,'deliveredAt',s.delivered_at) FROM marketplace_shipments s WHERE s.marketplace_order_id=o.id) AS shipment,(SELECT jsonb_build_object('id',z.id,'grossAmountMxn',z.gross_amount_mxn,'netAmountMxn',z.net_amount_mxn,'status',z.status) FROM marketplace_settlements z WHERE z.marketplace_order_id=o.id) AS settlement,(SELECT COALESCE(jsonb_agg(jsonb_build_object('eventType',e.event_type,'payload',e.payload,'occurredAt',e.occurred_at) ORDER BY e.occurred_at),'[]'::jsonb) FROM marketplace_order_events e WHERE e.marketplace_order_id=o.id) AS events FROM marketplace_orders o WHERE (o.seller_tenant_id=$1 OR o.buyer_tenant_id=$1) AND ($2::text IS NULL OR o.status=$2) ORDER BY o.created_at DESC LIMIT $3",
    [tenantId, filters.status || null, limit(filters.limit, 200)]
  );
  return rows;
}
async function transitionMarketplaceOrder(client, orderId, nextStatus, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(orderId, "marketplaceOrderId");
  const orderResult = await client.query(
    "SELECT * FROM marketplace_orders WHERE id=$1 AND (seller_tenant_id=$2 OR buyer_tenant_id=$2) FOR UPDATE",
    [id, tenantId]
  );
  const order = orderResult.rows[0];
  if (!order) throw new Error("Marketplace order not found in this workspace.");
  if (!["accepted", "confirmed", "cancelled", "disputed"].includes(nextStatus)) throw new Error("Unsupported marketplace order transition.");
  let updated;
  if (tenantId === order.seller_tenant_id && nextStatus === "accepted" && order.status === "requested") {
    await reserveSellerInventory(client, order);
    updated = await client.query("UPDATE marketplace_orders SET status='accepted',updated_at=now() WHERE id=$1 RETURNING *", [id]);
  } else if (tenantId === order.buyer_tenant_id && nextStatus === "confirmed" && order.status === "accepted") {
    updated = await client.query(
      "UPDATE marketplace_orders SET status='confirmed',buyer_confirmed_at=now(),updated_at=now() WHERE id=$1 RETURNING *",
      [id]
    );
  } else if (tenantId === order.buyer_tenant_id && nextStatus === "cancelled" && order.status === "requested") {
    updated = await client.query(
      "UPDATE marketplace_orders SET status='cancelled',cancellation_initiated_by='buyer',updated_at=now() WHERE id=$1 RETURNING *",
      [id]
    );
    await adjustBuyerRequirement(client, order, "release");
  } else if (tenantId === order.seller_tenant_id && nextStatus === "cancelled" && ["requested", "accepted", "confirmed"].includes(order.status)) {
    const shipment = await client.query(
      "SELECT id,dispatched_at FROM marketplace_shipments WHERE marketplace_order_id=$1 FOR UPDATE",
      [id]
    );
    if (shipment.rows[0]?.dispatched_at) throw new Error("A dispatched shipment cannot be cancelled; open a delivery dispute/return process.");
    if (shipment.rows[0]) {
      await client.query("UPDATE marketplace_shipments SET status='cancelled',updated_at=now() WHERE id=$1", [shipment.rows[0].id]);
    }
    if (order.status === "accepted" || order.status === "confirmed") await releaseSellerInventory(client, order);
    updated = await client.query(
      "UPDATE marketplace_orders SET status='cancelled',cancellation_initiated_by='seller',updated_at=now() WHERE id=$1 RETURNING *",
      [id]
    );
  } else if (tenantId === order.buyer_tenant_id && nextStatus === "disputed" && ["accepted", "confirmed", "in_transit"].includes(order.status)) {
    updated = await client.query("UPDATE marketplace_orders SET status='disputed',updated_at=now() WHERE id=$1 RETURNING *", [id]);
  } else {
    throw new Error("This tenant cannot perform that transition from the current order state.");
  }
  await appendOrderEvent(client, updated.rows[0], nextStatus, userId, { previousStatus: order.status });
  return updated.rows[0];
}
async function acknowledgeMarketplaceCancellation(client, orderId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(orderId, "marketplaceOrderId");
  const result = await client.query(
    "SELECT * FROM marketplace_orders WHERE id=$1 AND buyer_tenant_id=$2 FOR UPDATE",
    [id, tenantId]
  );
  const order = result.rows[0];
  if (!order || order.status !== "cancelled" || order.cancellation_initiated_by !== "seller") {
    throw new Error("No seller-initiated cancellation is awaiting this buyer's acknowledgement.");
  }
  if (order.cancellation_acknowledged_at) throw new Error("Cancellation has already been acknowledged.");
  const { rows } = await client.query(
    "UPDATE marketplace_orders SET cancellation_acknowledged_at=now(),updated_at=now() WHERE id=$1 RETURNING *",
    [id]
  );
  await adjustBuyerRequirement(client, order, "release");
  await appendOrderEvent(client, rows[0], "cancellation_acknowledged", userId, {});
  return rows[0];
}
async function createMarketplaceShipment(client, input, tenantId, userId, role) {
  requireWriter(role);
  const orderId = requiredId(input.marketplaceOrderId || input.orderId, "marketplaceOrderId");
  const orderResult = await client.query(
    "SELECT * FROM marketplace_orders WHERE id=$1 AND seller_tenant_id=$2 FOR UPDATE",
    [orderId, tenantId]
  );
  const order = orderResult.rows[0];
  if (!order || order.status !== "confirmed") throw new Error("Only the seller can ship a buyer-confirmed marketplace order.");
  const minTemperature = input.minTemperatureC === void 0 || input.minTemperatureC === null ? null : Number(input.minTemperatureC);
  const maxTemperature = input.maxTemperatureC === void 0 || input.maxTemperatureC === null ? null : Number(input.maxTemperatureC);
  if (minTemperature !== null && !Number.isFinite(minTemperature) || maxTemperature !== null && !Number.isFinite(maxTemperature)) {
    throw new Error("Cold-chain limits must be numeric.");
  }
  if (minTemperature !== null && maxTemperature !== null && minTemperature > maxTemperature) throw new Error("Minimum temperature cannot exceed maximum temperature.");
  const { rows } = await client.query(
    "INSERT INTO marketplace_shipments(marketplace_order_id,seller_tenant_id,buyer_tenant_id,carrier_name,vehicle_reference,origin,destination,planned_dispatch_at,estimated_arrival_at,cold_chain_required,min_temperature_c,max_temperature_c) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12) RETURNING *",
    [
      orderId,
      tenantId,
      order.buyer_tenant_id,
      input.carrierName || null,
      input.vehicleReference || null,
      jsonValue(input.origin, "origin"),
      jsonValue(input.destination, "destination"),
      input.plannedDispatchAt || null,
      input.estimatedArrivalAt || null,
      input.coldChainRequired === true,
      minTemperature,
      maxTemperature
    ]
  );
  await appendOrderEvent(client, order, "shipment_created", userId, { shipmentId: rows[0].id });
  return rows[0];
}
async function listMarketplaceShipments(client, tenantId) {
  const { rows } = await client.query(
    "SELECT s.id,s.marketplace_order_id,s.carrier_name,s.vehicle_reference,s.origin,s.destination,s.planned_dispatch_at,s.estimated_arrival_at,s.dispatched_at,s.delivered_at,s.receipt_confirmed_at,s.status,s.cold_chain_required,s.min_temperature_c,s.max_temperature_c,s.created_at,s.updated_at,o.commodity,o.production_kind,o.quantity,o.unit,o.status AS order_status,o.seller_display_name,o.buyer_display_name,(s.seller_tenant_id=$1) AS is_seller,(s.buyer_tenant_id=$1) AS is_buyer,(SELECT e.quality_disposition FROM marketplace_shipment_events e WHERE e.shipment_id=s.id AND e.event_type='delivered' ORDER BY e.occurred_at DESC LIMIT 1) AS receipt_disposition FROM marketplace_shipments s JOIN marketplace_orders o ON o.id=s.marketplace_order_id WHERE s.seller_tenant_id=$1 OR s.buyer_tenant_id=$1 ORDER BY s.created_at DESC LIMIT 250",
    [tenantId]
  );
  return rows;
}
async function recordMarketplaceShipmentEvent(client, shipmentId, input, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(shipmentId, "marketplaceShipmentId");
  const eventType = String(input.eventType || "").trim();
  const allowed3 = /* @__PURE__ */ new Set(["ready", "dispatched", "checkpoint", "temperature_reading", "delay", "incident", "delivered", "cancelled"]);
  if (!allowed3.has(eventType)) throw new Error("Unsupported marketplace shipment event type.");
  const result = await client.query(
    "SELECT s.*,o.id AS order_id,o.status AS order_status,o.seller_tenant_id AS order_seller_tenant_id,o.buyer_tenant_id AS order_buyer_tenant_id FROM marketplace_shipments s JOIN marketplace_orders o ON o.id=s.marketplace_order_id WHERE s.id=$1 AND (s.seller_tenant_id=$2 OR s.buyer_tenant_id=$2) FOR UPDATE OF o",
    [id, tenantId]
  );
  const shipment = result.rows[0];
  if (!shipment) throw new Error("Marketplace shipment not found in this workspace.");
  let assessment = null;
  if (tenantId === shipment.seller_tenant_id) {
    if (eventType === "delivered") throw new Error("Only the buyer can record delivery receipt and quality disposition.");
    if (shipment.dispatched_at && eventType === "cancelled") throw new Error("A dispatched shipment cannot be cancelled.");
    if (eventType === "dispatched" && shipment.order_status !== "confirmed") throw new Error("Only a confirmed order can be dispatched.");
    if (eventType === "checkpoint" && !shipment.dispatched_at) throw new Error("A checkpoint requires a prior dispatch event.");
    if (eventType === "temperature_reading") {
      assessment = assessShipmentEvent({
        eventType,
        temperatureC: input.temperatureC,
        minTemperatureC: shipment.min_temperature_c,
        maxTemperatureC: shipment.max_temperature_c,
        coldChainRequired: shipment.cold_chain_required
      });
    }
  } else {
    if (eventType !== "delivered") throw new Error("Only the seller can record operational shipment events.");
    if (shipment.order_status !== "in_transit" || !shipment.dispatched_at) throw new Error("Buyer receipt can only be recorded after dispatch.");
    if (!["accepted", "rejected", "quarantined"].includes(input.qualityDisposition)) {
      throw new Error("Buyer receipt requires accepted, rejected or quarantined quality disposition.");
    }
    const already = await client.query(
      "SELECT id FROM marketplace_shipment_events WHERE shipment_id=$1 AND event_type='delivered' LIMIT 1",
      [id]
    );
    if (already.rowCount) throw new Error("Buyer receipt has already been recorded.");
  }
  const latitude = input.latitude === void 0 || input.latitude === null ? null : Number(input.latitude);
  const longitude = input.longitude === void 0 || input.longitude === null ? null : Number(input.longitude);
  if (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) throw new Error("latitude must be between -90 and 90.");
  if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) throw new Error("longitude must be between -180 and 180.");
  const temperature = input.temperatureC === void 0 || input.temperatureC === null ? null : Number(input.temperatureC);
  if (temperature !== null && !Number.isFinite(temperature)) throw new Error("temperatureC must be numeric.");
  const occurredAt = input.occurredAt || (/* @__PURE__ */ new Date()).toISOString();
  const { rows } = await client.query(
    "INSERT INTO marketplace_shipment_events(shipment_id,seller_tenant_id,buyer_tenant_id,event_type,occurred_at,latitude,longitude,temperature_c,quality_disposition,notes,evidence_url,actor_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *",
    [
      id,
      shipment.seller_tenant_id,
      shipment.buyer_tenant_id,
      eventType,
      occurredAt,
      latitude,
      longitude,
      temperature,
      input.qualityDisposition || null,
      String(input.notes || "").slice(0, 2e3) || null,
      input.evidenceUrl || null,
      userId
    ]
  );
  if (tenantId === shipment.buyer_tenant_id && eventType === "delivered" && input.qualityDisposition === "accepted") {
    const buyerOrderResult = await client.query(
      "SELECT * FROM marketplace_orders WHERE id=$1 AND buyer_tenant_id=$2 FOR UPDATE",
      [shipment.order_id, tenantId]
    );
    const buyerOrder = buyerOrderResult.rows[0];
    if (!buyerOrder) throw new Error("Buyer workspace cannot reconcile its own requirement for this order.");
    if (buyerOrder.buyer_requirement_id) await adjustBuyerRequirement(client, buyerOrder, "fulfill");
  }
  if (tenantId === shipment.seller_tenant_id) {
    if (eventType === "ready") {
      await client.query("UPDATE marketplace_shipments SET status='ready',updated_at=now() WHERE id=$1", [id]);
    } else if (eventType === "dispatched") {
      await client.query(
        "UPDATE marketplace_shipments SET status='dispatched',dispatched_at=COALESCE(dispatched_at,$2),updated_at=now() WHERE id=$1",
        [id, occurredAt]
      );
      await client.query(
        "UPDATE marketplace_orders SET status='in_transit',updated_at=now() WHERE id=$1 AND status='confirmed'",
        [shipment.order_id]
      );
      await appendOrderEvent(client, { ...shipment, id: shipment.order_id }, "in_transit", userId, { shipmentId: id, dispatchedAt: occurredAt });
    } else if (eventType === "delay") {
      await client.query("UPDATE marketplace_shipments SET status='delayed',updated_at=now() WHERE id=$1", [id]);
    } else if (eventType === "incident" || assessment?.coldChainExcursion) {
      await client.query("UPDATE marketplace_shipments SET status='incident',updated_at=now() WHERE id=$1", [id]);
    } else if (eventType === "cancelled") {
      await client.query("UPDATE marketplace_shipments SET status='cancelled',updated_at=now() WHERE id=$1", [id]);
    } else if (eventType === "checkpoint" || eventType === "temperature_reading") {
      if (shipment.status === "delayed" && !assessment?.coldChainExcursion) {
        await client.query("UPDATE marketplace_shipments SET status='in_transit',updated_at=now() WHERE id=$1", [id]);
      }
    }
  } else if (input.qualityDisposition !== "accepted") {
    await client.query(
      "UPDATE marketplace_orders SET status='disputed',updated_at=now() WHERE id=$1 AND status='in_transit'",
      [shipment.order_id]
    );
    await appendOrderEvent(client, { ...shipment, id: shipment.order_id }, "disputed", userId, {
      shipmentId: id,
      qualityDisposition: input.qualityDisposition
    });
  }
  return { event: rows[0], assessment };
}
async function reconcileMarketplaceDelivery(client, shipmentId, tenantId, userId, role) {
  requireWriter(role);
  const id = requiredId(shipmentId, "marketplaceShipmentId");
  const result = await client.query(
    "SELECT s.id AS shipment_id,s.status AS shipment_status,s.dispatched_at,s.receipt_confirmed_at,o.* FROM marketplace_shipments s JOIN marketplace_orders o ON o.id=s.marketplace_order_id WHERE s.id=$1 AND s.seller_tenant_id=$2 FOR UPDATE OF s,o",
    [id, tenantId]
  );
  const record = result.rows[0];
  if (!record) throw new Error("Only the seller workspace can reconcile this shipment.");
  if (record.shipment_status === "delivered" || record.inventory_reconciled_at) throw new Error("Delivery inventory was already reconciled.");
  if (record.status !== "in_transit") throw new Error("The marketplace order must be in transit before delivery reconciliation.");
  if (record.shipment_status === "cancelled" || record.shipment_status === "incident") throw new Error("A cancelled or incident shipment cannot be reconciled as accepted delivery.");
  if (record.shipment_status !== "dispatched" && record.shipment_status !== "in_transit" && !record.dispatched_at) {
    throw new Error("A dispatched shipment is required before reconciliation.");
  }
  const receipt = await client.query(
    "SELECT id,quality_disposition,occurred_at FROM marketplace_shipment_events WHERE shipment_id=$1 AND event_type='delivered' AND buyer_tenant_id=$2 ORDER BY occurred_at DESC LIMIT 1",
    [id, record.buyer_tenant_id]
  );
  if (!receipt.rows[0] || receipt.rows[0].quality_disposition !== "accepted") {
    throw new Error("Buyer-confirmed accepted receipt is required before seller inventory reconciliation.");
  }
  const offer = await client.query(
    "UPDATE offers SET quantity=quantity-$3,reserved_quantity=reserved_quantity-$3,updated_at=now() WHERE id=$1 AND tenant_id=$2 AND quantity >= $3 AND reserved_quantity >= $3 RETURNING id",
    [record.seller_offer_id, record.seller_tenant_id, record.quantity]
  );
  const lot = await client.query(
    "UPDATE production_lots SET available_quantity=available_quantity-$3,reserved_quantity=reserved_quantity-$3,updated_at=now() WHERE id=$1 AND tenant_id=$2 AND available_quantity >= $3 AND reserved_quantity >= $3 RETURNING id",
    [record.seller_lot_id, record.seller_tenant_id, record.quantity]
  );
  if (!offer.rowCount || !lot.rowCount) throw new Error("Seller physical inventory or reservation does not reconcile to the delivered quantity.");
  await client.query(
    "UPDATE marketplace_shipments SET status='delivered',delivered_at=$2,receipt_confirmed_at=$2,updated_at=now() WHERE id=$1",
    [id, receipt.rows[0].occurred_at]
  );
  await refreshPublicOffer(client, record.seller_tenant_id, record.seller_offer_id);
  await client.query("SELECT set_config('app.marketplace_delivery_reconcile','true',true)");
  const { rows } = await client.query(
    "UPDATE marketplace_orders SET status='delivered',inventory_reconciled_at=now(),updated_at=now() WHERE id=$1 RETURNING *",
    [record.id]
  );
  await appendOrderEvent(client, rows[0], "inventory_reconciled", userId, {
    shipmentId: id,
    quantity: Number(record.quantity),
    unit: record.unit,
    receiptEventId: receipt.rows[0].id
  });
  return { order: rows[0], shipmentId: id, inventoryReconciled: true };
}
async function createMarketplaceSettlement(client, input, tenantId, userId, role) {
  requireWriter(role);
  const orderId = requiredId(input.marketplaceOrderId || input.orderId, "marketplaceOrderId");
  const result = await client.query(
    "SELECT * FROM marketplace_orders WHERE id=$1 AND seller_tenant_id=$2 FOR UPDATE",
    [orderId, tenantId]
  );
  const order = result.rows[0];
  if (!order || order.status !== "delivered" || !order.inventory_reconciled_at) {
    throw new Error("A delivered order with reconciled seller inventory is required before settlement.");
  }
  const gross = money(Number(order.quantity) * Number(order.unit_price_mxn), "grossAmountMxn");
  if (input.grossAmountMxn !== void 0 && Math.abs(money(input.grossAmountMxn, "grossAmountMxn") - gross) > 0.01) {
    throw new Error("Gross settlement amount must match the immutable order quantity and price.");
  }
  const deductions = money(input.deductionsMxn, "deductionsMxn");
  const logistics = money(input.logisticsAmountMxn, "logisticsAmountMxn");
  const net = Math.round((gross - deductions - logistics) * 100) / 100;
  if (net < 0) throw new Error("Deductions and logistics cannot exceed gross order value.");
  const { rows } = await client.query(
    "INSERT INTO marketplace_settlements(marketplace_order_id,seller_tenant_id,buyer_tenant_id,gross_amount_mxn,deductions_mxn,logistics_amount_mxn,net_amount_mxn,status) VALUES($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING *",
    [order.id, order.seller_tenant_id, order.buyer_tenant_id, gross, deductions, logistics, net]
  );
  await appendOrderEvent(client, order, "settlement_issued", userId, { settlementId: rows[0].id, netAmountMxn: net });
  await enqueueAccountingEvent(client, {
    sourceEventKey: "marketplace_settlement:" + rows[0].id,
    sourceType: "marketplace_settlement",
    sourceRecordId: rows[0].id,
    eventType: "agro.marketplace_settlement_issued",
    occurredAt: rows[0].created_at,
    transactionDate: rows[0].created_at,
    description: "Liquidaci\xF3n de venta B2B de producci\xF3n agropecuaria",
    amountMxn: gross,
    metadata: {
      sourceRecordType: "marketplace_settlement",
      sourceRecordId: rows[0].id,
      marketplaceOrderId: order.id,
      grossAmountMxn: gross,
      deductionsMxn: deductions,
      logisticsAmountMxn: logistics,
      netAmountMxn: net,
      currencyCode: "MXN"
    }
  }, tenantId);
  return rows[0];
}
async function recordMarketplaceSettlementPayment(client, input, tenantId, userId, role) {
  requireWriter(role);
  const settlementId = requiredId(input.settlementId, "settlementId");
  const amount = money(positive(input.amountMxn, "amountMxn"), "amountMxn");
  if (amount <= 0) throw new Error("amountMxn must be at least 0.01 MXN.");
  const reference = String(input.paymentReference || "").trim();
  const evidence = String(input.evidenceUrl || "").trim();
  if (!reference && !evidence) throw new Error("A payment reference or documentary evidence URL is required.");
  const settlementResult = await client.query(
    "SELECT * FROM marketplace_settlements WHERE id=$1 AND buyer_tenant_id=$2 FOR UPDATE",
    [settlementId, tenantId]
  );
  const settlement = settlementResult.rows[0];
  if (!settlement || !["pending", "partially_paid"].includes(settlement.status)) {
    throw new Error("Settlement not found or no longer open for buyer payment.");
  }
  const paidResult = await client.query(
    "SELECT COALESCE(SUM(amount_mxn),0)::numeric(14,2) AS paid FROM marketplace_settlement_payments WHERE settlement_id=$1 AND status='confirmed'",
    [settlementId]
  );
  const alreadyPaid = Number(paidResult.rows[0].paid);
  if (alreadyPaid + amount > Number(settlement.net_amount_mxn) + 5e-3) throw new Error("Payment exceeds the outstanding settlement balance.");
  const { rows } = await client.query(
    "INSERT INTO marketplace_settlement_payments(settlement_id,seller_tenant_id,buyer_tenant_id,amount_mxn,payment_reference,payment_method,evidence_url,status,actor_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,'confirmed',$8) RETURNING *",
    [
      settlementId,
      settlement.seller_tenant_id,
      settlement.buyer_tenant_id,
      amount,
      reference || null,
      input.paymentMethod || null,
      evidence || null,
      userId
    ]
  );
  const paid = alreadyPaid + amount;
  const nextStatus = paid >= Number(settlement.net_amount_mxn) - 5e-3 ? "paid" : "partially_paid";
  await client.query(
    "UPDATE marketplace_settlements SET status=$2,settled_at=CASE WHEN $2='paid' THEN now() ELSE NULL END WHERE id=$1",
    [settlementId, nextStatus]
  );
  await enqueueAccountingEvent(client, {
    sourceEventKey: "marketplace_payment:" + rows[0].id,
    sourceType: "marketplace_settlement_payment",
    sourceRecordId: rows[0].id,
    eventType: "agro.marketplace_payment_confirmed",
    occurredAt: rows[0].paid_at || (/* @__PURE__ */ new Date()).toISOString(),
    transactionDate: rows[0].paid_at || /* @__PURE__ */ new Date(),
    description: "Pago confirmado de compra B2B agropecuaria",
    amountMxn: amount,
    metadata: {
      sourceRecordType: "marketplace_settlement_payment",
      sourceRecordId: rows[0].id,
      settlementId,
      marketplaceOrderId: settlement.marketplace_order_id,
      sellerTenantId: settlement.seller_tenant_id,
      buyerTenantId: settlement.buyer_tenant_id,
      settlementStatus: nextStatus
    }
  }, tenantId);
  return {
    payment: rows[0],
    settlement: { ...settlement, status: nextStatus, settled_at: nextStatus === "paid" ? (/* @__PURE__ */ new Date()).toISOString() : null },
    totalConfirmedMxn: Math.round(paid * 100) / 100,
    outstandingMxn: Math.max(0, Math.round((Number(settlement.net_amount_mxn) - paid) * 100) / 100)
  };
}
async function listMarketplaceSettlements(client, tenantId) {
  const { rows } = await client.query(
    "SELECT s.id,s.marketplace_order_id,s.gross_amount_mxn,s.deductions_mxn,s.logistics_amount_mxn,s.net_amount_mxn,s.status,s.settled_at,s.created_at,(s.seller_tenant_id=$1) AS is_seller,(s.buyer_tenant_id=$1) AS is_buyer,(SELECT COALESCE(SUM(p.amount_mxn),0)::numeric(14,2) FROM marketplace_settlement_payments p WHERE p.settlement_id=s.id AND p.status='confirmed') AS total_confirmed_mxn,(SELECT COALESCE(SUM(p.amount_mxn),0)::numeric(14,2) FROM marketplace_settlement_payments p WHERE p.settlement_id=s.id AND p.status='confirmed') AS paid_amount_mxn,(SELECT COALESCE(jsonb_agg(jsonb_build_object('amountMxn',p.amount_mxn,'paymentReference',p.payment_reference,'paymentMethod',p.payment_method,'evidenceUrl',p.evidence_url,'status',p.status,'paidAt',p.paid_at) ORDER BY p.paid_at),'[]'::jsonb) FROM marketplace_settlement_payments p WHERE p.settlement_id=s.id) AS payments FROM marketplace_settlements s WHERE s.seller_tenant_id=$1 OR s.buyer_tenant_id=$1 ORDER BY s.created_at DESC LIMIT 250",
    [tenantId]
  );
  return rows;
}

// src/agri/marketplace-http.mjs
var writeRoles = /* @__PURE__ */ new Set(["owner", "admin", "operator"]);
var uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var bad = (send3, res, status, message) => send3(res, status, { error: message });
function allow(identity, send3, res) {
  if (!writeRoles.has(identity.role)) {
    bad(send3, res, 403, "Insufficient tenant role.");
    return false;
  }
  return true;
}
async function handleMarketplaceApi({ method, path, url, client, identity, readBody: readBody2, req, send: send3, res }) {
  if (method === "GET" && path === "/api/v1/marketplace/offers") {
    return send3(res, 200, { offers: await listMarketplaceOffers(client, {
      commodity: url.searchParams.get("commodity") || void 0,
      productionKind: url.searchParams.get("productionKind") || void 0,
      state: url.searchParams.get("state") || void 0,
      limit: url.searchParams.get("limit") || 100
    }) });
  }
  if (method === "POST" && path === "/api/v1/marketplace/offers") {
    if (!allow(identity, send3, res)) return true;
    const input = await readBody2(req);
    return send3(res, 201, { offer: await publishMarketplaceOffer(client, input.offerId, identity.tenantId, identity.userId, identity.role) });
  }
  const withdrawOffer = path.match(/^\/api\/v1\/marketplace\/offers\/([0-9a-f-]+)\/withdraw$/);
  if (method === "PATCH" && withdrawOffer) {
    if (!allow(identity, send3, res)) return true;
    if (!uuid.test(withdrawOffer[1])) return bad(send3, res, 400, "Invalid public offer ID."), true;
    return send3(res, 200, { offer: await withdrawMarketplaceOffer(client, withdrawOffer[1], identity.tenantId, identity.userId, identity.role) });
  }
  if (method === "GET" && path === "/api/v1/marketplace/demands") {
    return send3(res, 200, { demands: await listMarketplaceDemands(client, {
      commodity: url.searchParams.get("commodity") || void 0,
      productionKind: url.searchParams.get("productionKind") || void 0,
      state: url.searchParams.get("state") || void 0,
      limit: url.searchParams.get("limit") || 100
    }) });
  }
  if (method === "POST" && path === "/api/v1/marketplace/demands") {
    if (!allow(identity, send3, res)) return true;
    const input = await readBody2(req);
    return send3(res, 201, { demand: await publishMarketplaceDemand(client, input.requirementId, identity.tenantId, identity.userId, identity.role) });
  }
  const withdrawDemand = path.match(/^\/api\/v1\/marketplace\/demands\/([0-9a-f-]+)\/withdraw$/);
  if (method === "PATCH" && withdrawDemand) {
    if (!allow(identity, send3, res)) return true;
    if (!uuid.test(withdrawDemand[1])) return bad(send3, res, 400, "Invalid public demand ID."), true;
    return send3(res, 200, { demand: await withdrawMarketplaceDemand(client, withdrawDemand[1], identity.tenantId, identity.userId, identity.role) });
  }
  if (method === "GET" && path === "/api/v1/marketplace/matches") {
    return send3(res, 200, { matches: await listMarketplaceMatches(client, identity.tenantId) });
  }
  if (method === "GET" && path === "/api/v1/marketplace/orders") {
    return send3(res, 200, { orders: await listMarketplaceOrders(client, identity.tenantId, {
      status: url.searchParams.get("status") || void 0,
      limit: url.searchParams.get("limit") || 200
    }) });
  }
  if (method === "POST" && path === "/api/v1/marketplace/orders") {
    if (!allow(identity, send3, res)) return true;
    const input = await readBody2(req);
    const order = await createMarketplaceOrder(client, input, identity.tenantId, identity.userId, identity.role);
    return send3(res, 201, { order });
  }
  const acknowledgeCancel = path.match(/^\/api\/v1\/marketplace\/orders\/([0-9a-f-]+)\/acknowledge-cancellation$/);
  if (method === "POST" && acknowledgeCancel) {
    if (!allow(identity, send3, res)) return true;
    if (!uuid.test(acknowledgeCancel[1])) return bad(send3, res, 400, "Invalid marketplace order ID."), true;
    const order = await acknowledgeMarketplaceCancellation(client, acknowledgeCancel[1], identity.tenantId, identity.userId, identity.role);
    return send3(res, 200, { order });
  }
  const orderTransition = path.match(/^\/api\/v1\/marketplace\/orders\/([0-9a-f-]+)$/);
  if (method === "PATCH" && orderTransition) {
    if (!allow(identity, send3, res)) return true;
    if (!uuid.test(orderTransition[1])) return bad(send3, res, 400, "Invalid marketplace order ID."), true;
    const input = await readBody2(req);
    const order = await transitionMarketplaceOrder(client, orderTransition[1], input.status, identity.tenantId, identity.userId, identity.role);
    return send3(res, 200, { order });
  }
  if (method === "GET" && path === "/api/v1/marketplace/shipments") {
    return send3(res, 200, { shipments: await listMarketplaceShipments(client, identity.tenantId) });
  }
  if (method === "POST" && path === "/api/v1/marketplace/shipments") {
    if (!allow(identity, send3, res)) return true;
    const shipment = await createMarketplaceShipment(client, await readBody2(req), identity.tenantId, identity.userId, identity.role);
    return send3(res, 201, { shipment });
  }
  const shipmentEvent = path.match(/^\/api\/v1\/marketplace\/shipments\/([0-9a-f-]+)\/events$/);
  if (method === "POST" && shipmentEvent) {
    if (!allow(identity, send3, res)) return true;
    if (!uuid.test(shipmentEvent[1])) return bad(send3, res, 400, "Invalid marketplace shipment ID."), true;
    const result = await recordMarketplaceShipmentEvent(client, shipmentEvent[1], await readBody2(req), identity.tenantId, identity.userId, identity.role);
    return send3(res, 201, result);
  }
  const reconcile = path.match(/^\/api\/v1\/marketplace\/shipments\/([0-9a-f-]+)\/reconcile-delivery$/);
  if (method === "POST" && reconcile) {
    if (!allow(identity, send3, res)) return true;
    if (!uuid.test(reconcile[1])) return bad(send3, res, 400, "Invalid marketplace shipment ID."), true;
    return send3(res, 200, await reconcileMarketplaceDelivery(client, reconcile[1], identity.tenantId, identity.userId, identity.role));
  }
  if (method === "GET" && path === "/api/v1/marketplace/settlements") {
    return send3(res, 200, { settlements: await listMarketplaceSettlements(client, identity.tenantId) });
  }
  if (method === "POST" && path === "/api/v1/marketplace/settlements") {
    if (!allow(identity, send3, res)) return true;
    return send3(res, 201, { settlement: await createMarketplaceSettlement(client, await readBody2(req), identity.tenantId, identity.userId, identity.role) });
  }
  if (method === "POST" && path === "/api/v1/marketplace/settlement-payments") {
    if (!allow(identity, send3, res)) return true;
    return send3(res, 201, await recordMarketplaceSettlementPayment(client, await readBody2(req), identity.tenantId, identity.userId, identity.role));
  }
  return false;
}

// src/agri/accounting-http.mjs
var adminRoles = /* @__PURE__ */ new Set(["owner", "admin"]);
var uuid2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
  return true;
};
function allowed(identity, res) {
  if (!adminRoles.has(identity.role)) {
    send(res, 403, { error: "Only workspace owners and administrators can manage the Accountant connection." });
    return false;
  }
  return true;
}
async function handleAccountingConnectorApi({ method, path, client, identity, readBody: readBody2, req, res }) {
  if (method === "GET" && path === "/api/v1/accounting/connection") {
    if (!allowed(identity, res)) return true;
    const status = await getAccountingConnectionStatus(client, identity.tenantId);
    return send(res, 200, status);
  }
  if (method === "POST" && path === "/api/v1/accounting/connection") {
    if (!allowed(identity, res)) return true;
    const input = await readBody2(req);
    const organizationId = String(input.accountantOrganizationId || "").trim();
    const legalEntityId = String(input.accountantLegalEntityId || "").trim();
    const integrationToken = String(input.integrationToken || "").trim();
    if (!uuid2.test(organizationId) || !uuid2.test(legalEntityId)) {
      return send(res, 400, { error: "Accountant organization and legal entity must be valid UUIDs." });
    }
    if (!/^[a-f0-9]{64}$/i.test(integrationToken)) {
      return send(res, 400, { error: "Paste the one-time 64-character Accountant integration token." });
    }
    try {
      accountantEventsUrl();
      const verification = await fetch(accountantStatusUrl(identity.tenantId), {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(8e3),
        headers: { "Authorization": "Bearer " + integrationToken }
      });
      if (!verification.ok) throw new Error("Accountant rejected the token or its Agro tenant mapping (HTTP " + verification.status + ").");
      const mapped = await verification.json();
      if (mapped.sourceTenantId !== identity.tenantId || mapped.organizationId !== organizationId || mapped.legalEntityId !== legalEntityId) {
        throw new Error("The Accountant token is mapped to a different Agro tenant, organization or legal entity.");
      }
      const connection = await upsertAccountingConnection(client, identity.tenantId, {
        accountantOrganizationId: organizationId,
        accountantLegalEntityId: legalEntityId,
        integrationToken
      });
      await client.query(
        "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'accountant_connection_saved','accounting_connector',$1,$3::jsonb)",
        [identity.tenantId, identity.userId, JSON.stringify({ accountantOrganizationId: organizationId, accountantLegalEntityId: legalEntityId })]
      );
      return send(res, 201, { connected: true, connection, credentialStored: "encrypted", tokenReturned: false });
    } catch (error) {
      return send(res, 400, { error: error.message || "Unable to save Accountant connection." });
    }
  }
  if (method === "POST" && path === "/api/v1/accounting/connection/revoke") {
    if (!allowed(identity, res)) return true;
    const revoked = await revokeAccountingConnection(client, identity.tenantId);
    if (!revoked) return send(res, 404, { error: "No Accountant connection exists for this workspace." });
    await client.query(
      "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'accountant_connection_revoked','accounting_connector',$1,'{}'::jsonb)",
      [identity.tenantId, identity.userId]
    );
    return send(res, 200, { revoked: true });
  }
  if (method === "POST" && path === "/api/v1/accounting/sync") {
    if (!allowed(identity, res)) return true;
    try {
      const result = await syncAccountingOutbox(client, identity.tenantId);
      const status = await getAccountingConnectionStatus(client, identity.tenantId);
      return send(res, 200, { ...result, queue: status.queue, accountingSystem: "NODALTRA Accountant", posting: "draft_only" });
    } catch (error) {
      return send(res, 503, { error: error.message || "Accountant synchronization is unavailable." });
    }
  }
  return false;
}

// src/agri/network-domain.mjs
var ENTITY_TYPES = /* @__PURE__ */ new Set([
  "producer",
  "livestock_producer",
  "mixed_producer",
  "cooperative",
  "ejido",
  "association",
  "supplier",
  "buyer",
  "processor",
  "distributor",
  "wholesaler",
  "logistics_provider",
  "storage_provider",
  "technical_advisor",
  "veterinary_service",
  "research_center",
  "institution",
  "financial_service",
  "machinery_provider",
  "other"
]);
var CATEGORIES = /* @__PURE__ */ new Set([
  "production",
  "inputs",
  "machinery",
  "technical_assistance",
  "veterinary",
  "storage",
  "packing",
  "processing",
  "transport",
  "financing",
  "market_access",
  "water_irrigation",
  "labor",
  "training",
  "other"
]);
var SHARING = /* @__PURE__ */ new Set(["private", "network", "public"]);
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var clean = (v, max = 500) => String(v ?? "").trim().slice(0, max);
var optional = (v, max = 500) => clean(v, max) || null;
var tags = (v) => (Array.isArray(v) ? v : clean(v, 2e3).split(/[,;|]/)).map((x) => clean(x, 100)).filter(Boolean).slice(0, 30);
function normalizeEntityInput(input = {}) {
  const displayName = clean(input.displayName || input.name, 180);
  const municipality = clean(input.municipality, 100);
  const entityType = clean(input.entityType || "other", 40);
  const visibility = clean(input.visibility || "private", 20);
  const contactVisibility = clean(input.contactVisibility || "request_only", 20);
  const originType = clean(input.originType || "manual", 30);
  if (displayName.length < 2) throw new Error("El nombre debe tener al menos 2 caracteres.");
  if (!municipality) throw new Error("El municipio es obligatorio.");
  if (!ENTITY_TYPES.has(entityType)) throw new Error("Tipo de participante no permitido.");
  if (!SHARING.has(visibility)) throw new Error("Visibilidad de perfil no v\xE1lida.");
  if (!(/* @__PURE__ */ new Set(["private", "request_only", "network", "public"])).has(contactVisibility)) throw new Error("Visibilidad de contacto no v\xE1lida.");
  if (!(/* @__PURE__ */ new Set(["manual", "referral", "public_directory", "operator_import", "self_registration"])).has(originType)) throw new Error("Origen de registro no v\xE1lido.");
  const sourceUrl = optional(input.sourceUrl, 1e3);
  if (sourceUrl) {
    let u;
    try {
      u = new URL(sourceUrl);
    } catch {
      throw new Error("La fuente debe ser una URL HTTPS v\xE1lida.");
    }
    if (u.protocol !== "https:") throw new Error("La fuente debe usar HTTPS.");
  }
  const email = optional(input.email, 180);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Correo electr\xF3nico no v\xE1lido.");
  const producerId = optional(input.producerId, 50), buyerId = optional(input.buyerId, 50);
  if (producerId && !UUID.test(producerId)) throw new Error("Productor vinculado no v\xE1lido.");
  if (buyerId && !UUID.test(buyerId)) throw new Error("Comprador vinculado no v\xE1lido.");
  if (producerId && buyerId) throw new Error("Vincula un productor o un comprador, no ambos.");
  return {
    entityType,
    displayName,
    legalName: optional(input.legalName, 180),
    contactName: optional(input.contactName, 160),
    email,
    phone: optional(input.phone, 60),
    website: optional(input.website, 300),
    state: clean(input.state || "Quer\xE9taro", 100),
    municipality,
    locality: optional(input.locality, 120),
    sizeBand: (/* @__PURE__ */ new Set(["micro", "small", "medium", "large", "collective", "public", "unknown"])).has(input.sizeBand) ? input.sizeBand : "unknown",
    sectorFocus: tags(input.sectorFocus),
    commodities: tags(input.commodities),
    description: optional(input.description, 1200),
    notes: optional(input.notes, 2e3),
    originType,
    sourceName: optional(input.sourceName, 180),
    sourceUrl,
    visibility,
    contactVisibility,
    producerId,
    buyerId
  };
}
function normalizeResourceInput(input = {}, kind = "need") {
  const entityId = clean(input.entityId, 50), title = clean(input.title, 180), category = clean(input.category, 40);
  if (!UUID.test(entityId)) throw new Error("Selecciona una entidad v\xE1lida del workspace.");
  if (title.length < 2) throw new Error("El t\xEDtulo debe tener al menos 2 caracteres.");
  if (!CATEGORIES.has(category)) throw new Error("Categor\xEDa no permitida.");
  const shareScope = clean(input.shareScope || "private", 20);
  if (!SHARING.has(shareScope)) throw new Error("El alcance de publicaci\xF3n no es v\xE1lido.");
  const quantity = input.quantity === "" || input.quantity === void 0 || input.quantity === null ? null : Number(input.quantity);
  if (quantity !== null && (!Number.isFinite(quantity) || quantity <= 0)) throw new Error("La cantidad debe ser mayor que cero.");
  const capacity = input.capacityQuantity === "" || input.capacityQuantity === void 0 || input.capacityQuantity === null ? null : Number(input.capacityQuantity);
  if (kind === "capability" && capacity !== null && (!Number.isFinite(capacity) || capacity < 0)) throw new Error("La capacidad no puede ser negativa.");
  const urgency = clean(input.urgency || "normal", 20);
  if (!(/* @__PURE__ */ new Set(["low", "normal", "high", "urgent"])).has(urgency)) throw new Error("Prioridad de necesidad no v\xE1lida.");
  return {
    entityId,
    title,
    category,
    commodity: optional(input.commodity, 140),
    description: optional(input.description, 1200),
    quantity,
    capacityQuantity: capacity,
    unit: optional(input.unit, 40),
    municipality: optional(input.municipality, 100),
    serviceArea: tags(input.serviceArea),
    urgency,
    shareScope
  };
}
function validateImportBatch(records) {
  if (!Array.isArray(records) || records.length === 0) throw new Error("El archivo no contiene registros.");
  if (records.length > 200) throw new Error("Cada importaci\xF3n admite un m\xE1ximo de 200 registros.");
  return records;
}

// src/agri/network-http.mjs
var ADMIN = /* @__PURE__ */ new Set(["owner", "admin"]);
var WRITE = /* @__PURE__ */ new Set(["owner", "admin", "operator"]);
var UUID2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var bad2 = (message) => ({ error: message });
var SOURCES = [
  { code: "SEDEA_QRO", name: "Secretar\xEDa de Desarrollo Agropecuario de Quer\xE9taro", url: "https://www.queretaro.gob.mx/", kind: "institutional", use: "Vinculaci\xF3n territorial, programas, extensionismo y oficinas regionales.", caveat: "Confirmar oficina, responsable y cobertura antes de formalizar una relaci\xF3n." },
  { code: "SADER_QRO", name: "Representaci\xF3n AGRICULTURA Quer\xE9taro", url: "https://www.gob.mx/agricultura/queretaro/es", kind: "institutional", use: "Vinculaci\xF3n federal, distritos de desarrollo y programas.", caveat: "La ficha p\xFAblica es un punto de partida; comprobar tel\xE9fonos y responsables." },
  { code: "PROCURADURIA_AGRARIA_QRO", name: "Procuradur\xEDa Agraria \u2014 Representaci\xF3n Quer\xE9taro", url: "https://www.gob.mx/pa/documentos/representacion-queretaro", kind: "institutional", use: "Orientaci\xF3n y organizaci\xF3n agraria.", caveat: "Confirmar vigencia y datos de atenci\xF3n antes de usar." },
  { code: "INEGI_CA2022_QRO", name: "INEGI \u2014 Censo Agropecuario 2022, Quer\xE9taro", url: "https://www.inegi.org.mx/contenidos/saladeprensa/boletines/2023/CA_Def/CA_Def2022_Qro.pdf", kind: "official_statistics", use: "L\xEDnea base territorial y estructural del sector.", caveat: "Referencia 2022; no representa inventario ni disponibilidad actuales." },
  { code: "SIAP_AGRICULTURE", name: "SIAP \u2014 Datos abiertos agr\xEDcolas", url: "https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php", kind: "official_statistics", use: "Cultivos, superficie, producci\xF3n, rendimiento y valor.", caveat: "Cierres estad\xEDsticos hist\xF3ricos; no son contactos ni oferta actual." },
  { code: "SIAP_LIVESTOCK", name: "SIAP \u2014 Cierre pecuario", url: "https://nube.agricultura.gob.mx/cierre_pecuario/", kind: "official_statistics", use: "Producci\xF3n pecuaria por especie y producto.", caveat: "Datos agregados; no equivalen a inventarios individuales." },
  { code: "SNIIM", name: "Secretar\xEDa de Econom\xEDa \u2014 SNIIM", url: "https://www.economia-sniim.gob.mx/analisis/Precios.asp", kind: "market_reference", use: "Referencias de precios mayoristas.", caveat: "No sustituye precio en origen ni cotizaci\xF3n pactada." }
];
var requireWrite = (identity, send3, res) => {
  if (!WRITE.has(identity.role)) {
    send3(res, 403, bad2("Se requiere rol owner, admin u operator."));
    return false;
  }
  return true;
};
var requireAdmin = (identity, send3, res) => {
  if (!ADMIN.has(identity.role)) {
    send3(res, 403, bad2("Se requiere rol owner o admin."));
    return false;
  }
  return true;
};
async function audit(client, identity, action, type, id, details = {}) {
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5,$6::jsonb)",
    [identity.tenantId, identity.userId, action, type, id || null, JSON.stringify(details)]
  );
}
async function queueFollowup(client, identity, entityId, title, days = 2, relationshipId = null) {
  await client.query(
    "INSERT INTO network_followups(tenant_id,entity_id,relationship_id,title,channel,priority,due_at,created_by) VALUES($1,$2,$3,$4,'call','normal',now()+($5::integer*interval '1 day'),$6)",
    [identity.tenantId, entityId, relationshipId, title, days, identity.userId]
  );
}
async function insertEntity(client, identity, e, followup = true) {
  if (e.producerId) {
    const x = await client.query("SELECT id FROM producers WHERE tenant_id=$1 AND id=$2", [identity.tenantId, e.producerId]);
    if (!x.rows[0]) throw new Error("El productor vinculado no pertenece a este workspace.");
  }
  if (e.buyerId) {
    const x = await client.query("SELECT id FROM buyers WHERE tenant_id=$1 AND id=$2", [identity.tenantId, e.buyerId]);
    if (!x.rows[0]) throw new Error("El comprador vinculado no pertenece a este workspace.");
  }
  const { rows } = await client.query(
    "INSERT INTO network_entities(tenant_id,entity_type,producer_id,buyer_id,display_name,legal_name,website,state,municipality,locality,size_band,sector_focus,commodities,description,origin_type,source_name,source_url,visibility,contact_visibility,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING *",
    [identity.tenantId, e.entityType, e.producerId, e.buyerId, e.displayName, e.legalName, e.website, e.state, e.municipality, e.locality, e.sizeBand, e.sectorFocus, e.commodities, e.description, e.originType, e.sourceName, e.sourceUrl, e.visibility, e.contactVisibility, e.notes, identity.userId]
  );
  await client.query("INSERT INTO network_entity_contacts(tenant_id,entity_id,contact_name,email,phone) VALUES($1,$2,$3,$4,$5)", [identity.tenantId, rows[0].id, e.contactName, e.email, e.phone]);
  if (followup) await queueFollowup(client, identity, rows[0].id, "Validar perfil y establecer primer contacto con " + e.displayName, 2);
  await audit(client, identity, "network.entity.created", "network_entity", rows[0].id, { entityType: e.entityType, municipality: e.municipality, originType: e.originType });
  return rows[0];
}
async function syncExistingWorkspaceActors(client, tenantId) {
  await client.query(
    "INSERT INTO network_entities(tenant_id,entity_type,producer_id,display_name,legal_name,state,municipality,locality,verification_status,visibility,contact_visibility,origin_type,created_at,updated_at) SELECT p.tenant_id,CASE p.producer_type WHEN 'livestock' THEN 'livestock_producer' WHEN 'mixed' THEN 'mixed_producer' ELSE 'producer' END,p.id,p.display_name,p.legal_name,p.state,p.municipality,p.locality,p.verification_status,'private','request_only','manual',p.created_at,p.updated_at FROM producers p WHERE p.tenant_id=$1 ON CONFLICT(tenant_id,producer_id) WHERE producer_id IS NOT NULL DO NOTHING",
    [tenantId]
  );
  await client.query(
    "INSERT INTO network_entity_contacts(tenant_id,entity_id,contact_name,email,phone) SELECT p.tenant_id,n.id,NULL,p.email,p.phone FROM producers p JOIN network_entities n ON n.tenant_id=p.tenant_id AND n.producer_id=p.id WHERE p.tenant_id=$1 ON CONFLICT(tenant_id,entity_id) DO UPDATE SET email=EXCLUDED.email,phone=EXCLUDED.phone,updated_at=now()",
    [tenantId]
  );
  await client.query(
    "INSERT INTO network_entities(tenant_id,entity_type,buyer_id,display_name,legal_name,state,municipality,verification_status,visibility,contact_visibility,origin_type,created_at,updated_at) SELECT b.tenant_id,'buyer',b.id,b.display_name,b.legal_name,b.state,b.municipality,b.verification_status,'private','request_only','manual',b.created_at,b.updated_at FROM buyers b WHERE b.tenant_id=$1 ON CONFLICT(tenant_id,buyer_id) WHERE buyer_id IS NOT NULL DO NOTHING",
    [tenantId]
  );
  await client.query(
    "INSERT INTO network_entity_contacts(tenant_id,entity_id,contact_name,email,phone) SELECT b.tenant_id,n.id,b.contact_name,b.email,b.phone FROM buyers b JOIN network_entities n ON n.tenant_id=b.tenant_id AND n.buyer_id=b.id WHERE b.tenant_id=$1 ON CONFLICT(tenant_id,entity_id) DO UPDATE SET contact_name=EXCLUDED.contact_name,email=EXCLUDED.email,phone=EXCLUDED.phone,updated_at=now()",
    [tenantId]
  );
}
async function handleNetworkApi({ method, path, url, client, identity, readBody: readBody2, send: send3, res, req }) {
  if (!path.startsWith("/api/v1/network/")) return false;
  const tenantId = identity.tenantId;
  if (method === "GET" && path === "/api/v1/network/catalog") {
    const { rows } = await client.query("SELECT municipality,region_code,region_label,sort_order FROM network_municipalities ORDER BY sort_order");
    return send3(res, 200, { municipalities: rows, sources: SOURCES });
  }
  if (method === "GET" && path === "/api/v1/network/overview") {
    await syncExistingWorkspaceActors(client, tenantId);
    const [counts, coverage] = await Promise.all([
      client.query("SELECT (SELECT count(*) FROM network_entities WHERE tenant_id=$1)::int AS own_entities,(SELECT count(*) FROM network_entities WHERE tenant_id<>$1)::int AS shared_entities,(SELECT count(*) FROM network_entities WHERE tenant_id=$1 AND verification_status IN ('unverified','pending'))::int AS pending_review,(SELECT count(*) FROM network_needs WHERE tenant_id=$1 AND status='open')::int AS open_needs,(SELECT count(*) FROM network_capabilities WHERE tenant_id=$1 AND status='active')::int AS active_capabilities,(SELECT count(*) FROM network_relationships WHERE tenant_id=$1 AND status IN ('prospect','contacted','connected'))::int AS active_relationships,(SELECT count(*) FROM network_followups WHERE tenant_id=$1 AND status IN ('open','in_progress'))::int AS open_followups,(SELECT count(*) FROM network_followups WHERE tenant_id=$1 AND status IN ('open','in_progress') AND due_at<now())::int AS overdue_followups", [tenantId]),
      client.query("SELECT m.municipality,m.region_code,m.region_label,count(e.id) FILTER(WHERE e.tenant_id=$1)::int AS own_entities,count(e.id) FILTER(WHERE e.tenant_id<>$1)::int AS shared_entities FROM network_municipalities m LEFT JOIN network_entities e ON lower(e.municipality)=lower(m.municipality) AND lower(e.state) IN ('quer\xE9taro','queretaro') GROUP BY m.municipality,m.region_code,m.region_label,m.sort_order ORDER BY m.sort_order", [tenantId])
    ]);
    return send3(res, 200, { overview: counts.rows[0], coverage: coverage.rows });
  }
  if (method === "GET" && path === "/api/v1/network/entities") {
    await syncExistingWorkspaceActors(client, tenantId);
    const q = String(url.searchParams.get("q") || "").trim().slice(0, 120);
    const type = String(url.searchParams.get("entityType") || "").trim();
    const municipality = String(url.searchParams.get("municipality") || "").trim();
    const { rows } = await client.query(
      "SELECT e.id,e.tenant_id,e.entity_type,e.display_name,e.legal_name,c.email,c.phone,c.contact_name,e.website,e.state,e.municipality,e.locality,e.size_band,e.sector_focus,e.commodities,e.description,e.origin_type,e.source_name,e.source_url,e.verification_status,e.visibility,e.contact_visibility,e.producer_id,e.buyer_id,e.created_at,(e.tenant_id=$1) AS is_own FROM network_entities e LEFT JOIN network_entity_contacts c ON c.tenant_id=e.tenant_id AND c.entity_id=e.id WHERE ($2='' OR e.entity_type=$2) AND ($3='' OR lower(e.municipality)=lower($3)) AND ($4='' OR concat_ws(' ',e.display_name,e.legal_name,array_to_string(e.commodities,' '),array_to_string(e.sector_focus,' '),e.description,e.locality) ILIKE '%'||$4||'%') ORDER BY (e.tenant_id=$1) DESC,e.updated_at DESC LIMIT 300",
      [tenantId, type, municipality, q]
    );
    return send3(res, 200, { entities: rows });
  }
  if (method === "POST" && path === "/api/v1/network/entities") {
    if (!requireWrite(identity, send3, res)) return true;
    const raw = await readBody2(req);
    const e = normalizeEntityInput(raw);
    if ((e.visibility !== "private" || ["network", "public"].includes(e.contactVisibility)) && raw.shareConsent !== true) return send3(res, 400, bad2("Confirma la autorizaci\xF3n para compartir perfil o contacto."));
    const entity = await insertEntity(client, identity, e, true);
    return send3(res, 201, { entity });
  }
  if (method === "POST" && path === "/api/v1/network/import") {
    if (!requireWrite(identity, send3, res)) return true;
    const input = await readBody2(req);
    const records = validateImportBatch(input.records);
    let imported = 0, duplicates = 0;
    const errors = [];
    for (let i = 0; i < records.length; i++) {
      const savepoint = "network_import_" + i;
      await client.query("SAVEPOINT " + savepoint);
      try {
        const e = normalizeEntityInput({
          ...records[i],
          originType: records[i].originType || "operator_import",
          sourceName: records[i].sourceName || input.sourceName || "Importaci\xF3n CSV",
          visibility: "private",
          contactVisibility: "request_only",
          producerId: null,
          buyerId: null
        });
        const existing = await client.query(
          "SELECT id FROM network_entities WHERE tenant_id=$1 AND lower(display_name)=lower($2) AND lower(municipality)=lower($3) LIMIT 1",
          [tenantId, e.displayName, e.municipality]
        );
        if (existing.rows[0]) {
          duplicates++;
          await client.query("RELEASE SAVEPOINT " + savepoint);
          continue;
        }
        await insertEntity(client, identity, e, true);
        imported++;
        await client.query("RELEASE SAVEPOINT " + savepoint);
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT " + savepoint);
        await client.query("RELEASE SAVEPOINT " + savepoint);
        errors.push({ row: i + 1, error: error.message });
      }
    }
    await audit(client, identity, "network.entities.imported", "network_entity", null, { imported, duplicates, errors: errors.length });
    return send3(res, 200, { imported, duplicates, errors });
  }
  const verify = path.match(/^\/api\/v1\/network\/entities\/([0-9a-f-]+)\/verify$/);
  if (method === "POST" && verify) {
    if (!requireAdmin(identity, send3, res)) return true;
    if (!UUID2.test(verify[1])) return send3(res, 400, bad2("ID de participante inv\xE1lido."));
    const input = await readBody2(req);
    if (input.evidenceConfirmed !== true || !input.evidenceUrl || !/^https:\/\//i.test(String(input.evidenceUrl))) return send3(res, 400, bad2("La verificaci\xF3n exige revisi\xF3n humana confirmada y evidencia HTTPS."));
    const { rows } = await client.query(
      "UPDATE network_entities SET verification_status='verified',source_url=$2,source_checked_at=now(),verified_by=$3,verified_at=now(),updated_at=now() WHERE id=$1 AND tenant_id=$4 RETURNING id,display_name,verification_status,verified_at",
      [verify[1], String(input.evidenceUrl).slice(0, 1e3), identity.userId, tenantId]
    );
    if (!rows[0]) return send3(res, 404, bad2("Participante no encontrado en este workspace."));
    await audit(client, identity, "network.entity.verified", "network_entity", verify[1], { evidenceUrl: input.evidenceUrl });
    return send3(res, 200, { entity: rows[0] });
  }
  const visibility = path.match(/^\/api\/v1\/network\/entities\/([0-9a-f-]+)\/visibility$/);
  if (method === "PATCH" && visibility) {
    if (!requireWrite(identity, send3, res)) return true;
    if (!UUID2.test(visibility[1])) return send3(res, 400, bad2("ID de participante inv\xE1lido."));
    const input = await readBody2(req), v = String(input.visibility || "private"), c = String(input.contactVisibility || "request_only");
    if (!["private", "network", "public"].includes(v) || !["private", "request_only", "network", "public"].includes(c)) return send3(res, 400, bad2("Configuraci\xF3n de visibilidad no v\xE1lida."));
    if ((v !== "private" || ["network", "public"].includes(c)) && input.shareConsent !== true) return send3(res, 400, bad2("Confirma la autorizaci\xF3n para compartir perfil o contacto."));
    const { rows } = await client.query(
      "UPDATE network_entities SET visibility=$2,contact_visibility=$3,updated_at=now() WHERE id=$1 AND tenant_id=$4 RETURNING id,display_name,visibility,contact_visibility",
      [visibility[1], v, c, tenantId]
    );
    if (!rows[0]) return send3(res, 404, bad2("Participante no encontrado en este workspace."));
    await audit(client, identity, "network.entity.visibility_changed", "network_entity", visibility[1], { visibility: v, contactVisibility: c });
    return send3(res, 200, { entity: rows[0] });
  }
  if (method === "POST" && path === "/api/v1/network/capabilities") {
    if (!requireWrite(identity, send3, res)) return true;
    const input = normalizeResourceInput(await readBody2(req), "capability");
    const owns = await client.query("SELECT id,visibility FROM network_entities WHERE id=$1 AND tenant_id=$2", [input.entityId, tenantId]);
    if (!owns.rows[0]) return send3(res, 404, bad2("La capacidad debe pertenecer a un participante del workspace."));
    if (input.shareScope !== "private" && !["network", "public"].includes(owns.rows[0].visibility)) return send3(res, 409, bad2("Comparte primero el perfil del participante antes de publicar su capacidad."));
    const { rows } = await client.query(
      "INSERT INTO network_capabilities(tenant_id,entity_id,category,title,commodity,description,capacity_quantity,unit,municipality,service_area,share_scope) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *",
      [tenantId, input.entityId, input.category, input.title, input.commodity, input.description, input.capacityQuantity, input.unit, input.municipality, input.serviceArea, input.shareScope]
    );
    await queueFollowup(client, identity, input.entityId, "Confirmar capacidad y disponibilidad: " + input.title, 3);
    await audit(client, identity, "network.capability.created", "network_capability", rows[0].id, { category: input.category, shareScope: input.shareScope });
    return send3(res, 201, { capability: rows[0] });
  }
  if (method === "GET" && path === "/api/v1/network/capabilities") {
    const { rows } = await client.query("SELECT c.*,e.display_name AS entity_name,e.entity_type,e.municipality AS entity_municipality,(c.tenant_id=$1) AS is_own FROM network_capabilities c JOIN network_entities e ON e.id=c.entity_id ORDER BY (c.tenant_id=$1) DESC,c.updated_at DESC LIMIT 300", [tenantId]);
    return send3(res, 200, { capabilities: rows });
  }
  if (method === "POST" && path === "/api/v1/network/needs") {
    if (!requireWrite(identity, send3, res)) return true;
    const input = normalizeResourceInput(await readBody2(req), "need");
    const owns = await client.query("SELECT id,visibility FROM network_entities WHERE id=$1 AND tenant_id=$2", [input.entityId, tenantId]);
    if (!owns.rows[0]) return send3(res, 404, bad2("La necesidad debe pertenecer a un participante del workspace."));
    if (input.shareScope !== "private" && !["network", "public"].includes(owns.rows[0].visibility)) return send3(res, 409, bad2("Comparte primero el perfil del participante antes de publicar su necesidad."));
    const { rows } = await client.query(
      "INSERT INTO network_needs(tenant_id,entity_id,category,title,commodity,description,quantity,unit,municipality,urgency,share_scope) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *",
      [tenantId, input.entityId, input.category, input.title, input.commodity, input.description, input.quantity, input.unit, input.municipality, input.urgency, input.shareScope]
    );
    await queueFollowup(client, identity, input.entityId, "Dar seguimiento a la necesidad: " + input.title, 2);
    await audit(client, identity, "network.need.created", "network_need", rows[0].id, { category: input.category, shareScope: input.shareScope });
    return send3(res, 201, { need: rows[0] });
  }
  if (method === "GET" && path === "/api/v1/network/needs") {
    const { rows } = await client.query("SELECT n.*,e.display_name AS entity_name,e.entity_type,e.municipality AS entity_municipality,(n.tenant_id=$1) AS is_own FROM network_needs n JOIN network_entities e ON e.id=n.entity_id ORDER BY (n.tenant_id=$1) DESC,n.updated_at DESC LIMIT 300", [tenantId]);
    return send3(res, 200, { needs: rows });
  }
  if (method === "GET" && path === "/api/v1/network/matches") {
    const { rows } = await client.query(
      "SELECT n.id AS need_id,n.entity_id AS requester_entity_id,ne.display_name AS requester_name,n.title AS need_title,n.category,n.commodity,n.quantity,n.unit,n.municipality,n.urgency,c.id AS capability_id,c.entity_id AS provider_entity_id,ce.display_name AS provider_name,c.title AS capability_title,c.capacity_quantity,c.unit AS capacity_unit,c.municipality AS provider_municipality,(n.tenant_id=$1) AS need_is_own,(c.tenant_id=$1) AS capability_is_own,CASE WHEN n.municipality IS NOT NULL AND c.municipality=n.municipality THEN 100 WHEN n.municipality IS NOT NULL AND c.service_area @> ARRAY[n.municipality]::text[] THEN 90 ELSE 70 END AS match_score,CASE WHEN n.quantity IS NULL OR c.capacity_quantity IS NULL THEN 'unconfirmed' WHEN c.capacity_quantity>=n.quantity THEN 'sufficient' ELSE 'partial' END AS capacity_fit FROM network_needs n JOIN network_capabilities c ON c.category=n.category AND (n.commodity IS NULL OR c.commodity IS NULL OR lower(n.commodity)=lower(c.commodity)) JOIN network_entities ne ON ne.id=n.entity_id JOIN network_entities ce ON ce.id=c.entity_id WHERE n.status='open' AND c.status='active' AND n.entity_id<>c.entity_id AND (n.municipality IS NULL OR c.municipality=n.municipality OR c.service_area @> ARRAY[n.municipality]::text[] OR (c.municipality IS NULL AND cardinality(c.service_area)=0)) ORDER BY match_score DESC,CASE n.urgency WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'normal' THEN 2 ELSE 1 END DESC,n.created_at DESC LIMIT 150",
      [tenantId]
    );
    return send3(res, 200, { matches: rows });
  }
  if (method === "POST" && path === "/api/v1/network/relationships") {
    if (!requireWrite(identity, send3, res)) return true;
    const input = await readBody2(req);
    if (!UUID2.test(String(input.sourceEntityId || "")) || !UUID2.test(String(input.targetEntityId || ""))) return send3(res, 400, bad2("Selecciona los dos participantes de la conexi\xF3n."));
    if (input.sourceEntityId === input.targetEntityId) return send3(res, 400, bad2("Un participante no puede conectarse consigo mismo."));
    const type = String(input.relationshipType || "other");
    if (!["producer_of", "supplier_to", "buys_from", "advises", "transports_for", "stores_for", "member_of", "cooperates_with", "refers_to", "other"].includes(type)) return send3(res, 400, bad2("Tipo de relaci\xF3n no permitido."));
    const [source, target] = await Promise.all([
      client.query("SELECT id FROM network_entities WHERE id=$1 AND tenant_id=$2", [input.sourceEntityId, tenantId]),
      client.query("SELECT id,tenant_id,display_name FROM network_entities WHERE id=$1", [input.targetEntityId])
    ]);
    if (!source.rows[0]) return send3(res, 404, bad2("El participante de origen no pertenece al workspace."));
    if (!target.rows[0]) return send3(res, 404, bad2("El perfil destino no est\xE1 compartido con la red o no existe."));
    const existing = await client.query(
      "SELECT id FROM network_relationships WHERE tenant_id=$1 AND source_entity_id=$2 AND target_entity_id=$3 AND relationship_type=$4 AND status<>'inactive' LIMIT 1",
      [tenantId, input.sourceEntityId, input.targetEntityId, type]
    );
    if (existing.rows[0]) return send3(res, 409, bad2("Esta conexi\xF3n ya existe en el pipeline."));
    const { rows } = await client.query(
      "INSERT INTO network_relationships(tenant_id,source_entity_id,target_entity_id,target_tenant_id,target_name_snapshot,relationship_type,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [tenantId, input.sourceEntityId, input.targetEntityId, target.rows[0].tenant_id, target.rows[0].display_name, String(input.notes || "").slice(0, 1200) || null, identity.userId]
    );
    await queueFollowup(client, identity, input.sourceEntityId, "Contactar a " + target.rows[0].display_name, 3, rows[0].id);
    await audit(client, identity, "network.relationship.created", "network_relationship", rows[0].id, { targetEntityId: input.targetEntityId, relationshipType: type });
    return send3(res, 201, { relationship: rows[0] });
  }
  if (method === "GET" && path === "/api/v1/network/relationships") {
    const { rows } = await client.query("SELECT r.*,s.display_name AS source_name,r.target_name_snapshot AS target_name FROM network_relationships r JOIN network_entities s ON s.id=r.source_entity_id ORDER BY r.updated_at DESC LIMIT 300");
    return send3(res, 200, { relationships: rows });
  }
  const rel = path.match(/^\/api\/v1\/network\/relationships\/([0-9a-f-]+)$/);
  if (method === "PATCH" && rel) {
    if (!requireWrite(identity, send3, res)) return true;
    if (!UUID2.test(rel[1])) return send3(res, 400, bad2("ID de conexi\xF3n no v\xE1lido."));
    const input = await readBody2(req);
    if (!["prospect", "contacted", "connected", "declined", "inactive"].includes(input.status)) return send3(res, 400, bad2("Estado de conexi\xF3n no v\xE1lido."));
    const { rows } = await client.query("UPDATE network_relationships SET status=$2,last_contacted_at=CASE WHEN $2 IN ('contacted','connected') THEN now() ELSE last_contacted_at END,updated_at=now() WHERE id=$1 AND tenant_id=$3 RETURNING *", [rel[1], input.status, tenantId]);
    if (!rows[0]) return send3(res, 404, bad2("Conexi\xF3n no encontrada."));
    await audit(client, identity, "network.relationship.status_changed", "network_relationship", rel[1], { status: input.status });
    return send3(res, 200, { relationship: rows[0] });
  }
  if (method === "POST" && path === "/api/v1/network/followups") {
    if (!requireWrite(identity, send3, res)) return true;
    const input = await readBody2(req), title = String(input.title || "").trim().slice(0, 180);
    if (title.length < 2) return send3(res, 400, bad2("Escribe el objetivo del seguimiento."));
    const entityId = input.entityId ? String(input.entityId) : null;
    if (entityId && !UUID2.test(entityId)) return send3(res, 400, bad2("Entidad del seguimiento no v\xE1lida."));
    if (entityId) {
      const owns = await client.query("SELECT id FROM network_entities WHERE id=$1 AND tenant_id=$2", [entityId, tenantId]);
      if (!owns.rows[0]) return send3(res, 404, bad2("La entidad debe pertenecer al workspace."));
    }
    const channel = String(input.channel || "call"), priority = String(input.priority || "normal");
    if (!["call", "whatsapp", "email", "visit", "meeting", "other"].includes(channel)) return send3(res, 400, bad2("Canal no v\xE1lido."));
    if (!["low", "normal", "high", "urgent"].includes(priority)) return send3(res, 400, bad2("Prioridad no v\xE1lida."));
    const dueAt = input.dueAt ? new Date(input.dueAt) : null;
    if (dueAt && Number.isNaN(dueAt.getTime())) return send3(res, 400, bad2("Fecha l\xEDmite no v\xE1lida."));
    const { rows } = await client.query(
      "INSERT INTO network_followups(tenant_id,entity_id,title,channel,priority,due_at,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [tenantId, entityId, title, channel, priority, dueAt, String(input.notes || "").slice(0, 1200) || null, identity.userId]
    );
    return send3(res, 201, { followup: rows[0] });
  }
  if (method === "GET" && path === "/api/v1/network/followups") {
    const { rows } = await client.query("SELECT f.*,e.display_name AS entity_name FROM network_followups f LEFT JOIN network_entities e ON e.id=f.entity_id WHERE f.status IN ('open','in_progress') ORDER BY f.due_at ASC NULLS LAST,f.created_at DESC LIMIT 300");
    return send3(res, 200, { followups: rows });
  }
  const followup = path.match(/^\/api\/v1\/network\/followups\/([0-9a-f-]+)$/);
  if (method === "PATCH" && followup) {
    if (!requireWrite(identity, send3, res)) return true;
    if (!UUID2.test(followup[1])) return send3(res, 400, bad2("ID de seguimiento no v\xE1lido."));
    const input = await readBody2(req);
    if (!["open", "in_progress", "done", "cancelled"].includes(input.status)) return send3(res, 400, bad2("Estado de seguimiento no v\xE1lido."));
    const { rows } = await client.query(
      "UPDATE network_followups SET status=$2,outcome=COALESCE($3,outcome),completed_by=CASE WHEN $2='done' THEN $4 ELSE completed_by END,completed_at=CASE WHEN $2='done' THEN now() WHEN $2='open' THEN NULL ELSE completed_at END,updated_at=now() WHERE id=$1 AND tenant_id=$5 RETURNING *",
      [followup[1], input.status, String(input.outcome || "").slice(0, 1200) || null, identity.userId, tenantId]
    );
    if (!rows[0]) return send3(res, 404, bad2("Seguimiento no encontrado."));
    return send3(res, 200, { followup: rows[0] });
  }
  return send3(res, 404, bad2("Ruta Network OS no encontrada."));
}

// public/harvest-scenario.mjs
function evaluateHarvest(input) {
  const keys = ["areaHa", "yieldKgHa", "lossPct", "priceKg", "costPerHa", "fixedCost", "handlingKg"];
  const v = {};
  for (const k of keys) {
    if (input[k] === void 0 || input[k] === null || String(input[k]).trim() === "") throw new Error("Completa todos los campos.");
    const n = Number(input[k]);
    if (!Number.isFinite(n) || n < 0) throw new Error("Usa valores num\xE9ricos no negativos.");
    v[k] = n;
  }
  if (v.areaHa <= 0 || v.lossPct > 100) throw new Error("La superficie debe ser positiva y la merma no puede superar 100%.");
  const grossKg = v.areaHa * v.yieldKgHa, lostKg = grossKg * v.lossPct / 100, saleableKg = grossKg - lostKg;
  const productionCost = v.areaHa * v.costPerHa + v.fixedCost;
  const handlingCost = saleableKg * v.handlingKg, totalCost = productionCost + handlingCost;
  const revenue = saleableKg * v.priceKg, margin = revenue - totalCost;
  const breakEvenPrice = saleableKg > 0 ? totalCost / saleableKg : null;
  const results = { grossKg, lostKg, saleableKg, productionCost, handlingCost, totalCost, revenue, margin, breakEvenPrice };
  if (Object.values(results).some((x) => x !== null && !Number.isFinite(x))) throw new Error("Los valores exceden el rango admitido.");
  return results;
}

// src/agri/harvest-scenarios.mjs
var INPUT_KEYS = ["areaHa", "yieldKgHa", "lossPct", "priceKg", "costPerHa", "fixedCost", "handlingKg"];
var UUID3 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function normalizeScenario(input) {
  const scenarioName = String(input.scenarioName ?? "").trim();
  if (!scenarioName || scenarioName.length > 120) throw new Error("scenarioName is required and must be 120 characters or less.");
  const values = Object.fromEntries(INPUT_KEYS.map((key) => [key, input[key]]));
  const normalized = Object.fromEntries(INPUT_KEYS.map((key) => {
    const value = Number(values[key]);
    if (values[key] === void 0 || values[key] === null || String(values[key]).trim() === "" || !Number.isFinite(value)) {
      throw new Error(key + " must be a finite number.");
    }
    return [key, value];
  }));
  const results = evaluateHarvest(normalized);
  const seasonId = input.seasonId ? String(input.seasonId).trim() : null;
  if (seasonId && !UUID3.test(seasonId)) throw new Error("Invalid field season ID.");
  return { scenarioName, seasonId, inputs: normalized, results };
}
async function createHarvestScenario(client, input, tenantId, userId) {
  const scenario = normalizeScenario(input);
  if (scenario.seasonId) {
    const season = await client.query(
      "SELECT id FROM field_seasons WHERE tenant_id=$1 AND id=$2",
      [tenantId, scenario.seasonId]
    );
    if (!season.rows[0]) throw new Error("Field season not found in this workspace.");
  }
  const { rows } = await client.query(
    "INSERT INTO harvest_scenarios(tenant_id,scenario_name,season_id,inputs,results,created_by) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6) RETURNING id,scenario_name,season_id,inputs,results,currency,created_at",
    [
      tenantId,
      scenario.scenarioName,
      scenario.seasonId,
      JSON.stringify(scenario.inputs),
      JSON.stringify(scenario.results),
      userId
    ]
  );
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'created','harvest_scenario',$3,$4::jsonb)",
    [tenantId, userId, rows[0].id, JSON.stringify({ seasonId: scenario.seasonId, model: "producer-inputs-formula-v1" })]
  );
  return { ...rows[0], modelVersion: "producer-inputs-formula-v1", disclaimer: "Planning estimate from producer-entered assumptions; not a yield guarantee, official forecast or market quote." };
}
async function listHarvestScenarios(client) {
  const { rows } = await client.query(
    "SELECT id,scenario_name,season_id,inputs,results,currency,created_at FROM harvest_scenarios ORDER BY created_at DESC LIMIT 100"
  );
  return rows;
}

// src/agri/forecast.mjs
var percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index), upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
};
function buildYieldBaseline({ areaHectares, historicalYieldsKgHa, currentCrop, productionSystem, minimumCycles = 5 }) {
  const area = Number(areaHectares);
  if (!Number.isFinite(area) || area <= 0) throw new Error("areaHectares must be positive.");
  const valid = (historicalYieldsKgHa || []).map(Number).filter((v) => Number.isFinite(v) && v > 0);
  if (valid.length < minimumCycles) return {
    status: "insufficient_data",
    forecast: null,
    requiredCycles: minimumCycles,
    availableCycles: valid.length,
    explanation: "At least " + minimumCycles + " comparable closed seasons with actual harvest outcomes are required.",
    modelVersion: "yield-baseline-v1",
    method: "historical_percentile_baseline"
  };
  const low = percentile(valid, 0.2), median = percentile(valid, 0.5), high = percentile(valid, 0.8);
  return {
    status: "exploratory",
    modelVersion: "yield-baseline-v1",
    method: "historical_percentile_baseline",
    crop: currentCrop,
    productionSystem,
    sampleCycles: valid.length,
    yieldKgHa: { p20: low, p50: median, p80: high },
    expectedQuantityKg: Math.round(median * area * 100) / 100,
    lowerQuantityKg: Math.round(low * area * 100) / 100,
    upperQuantityKg: Math.round(high * area * 100) / 100,
    areaHectares: area,
    calibrationStatus: "exploratory",
    explanation: "Descriptive historical range; not a calibrated probability interval. Weather, pests, irrigation, input timing and field condition are not yet modelled."
  };
}
function reconcileHarvest({ grossQuantity, saleableQuantity, rejectedQuantity = 0, lostQuantity = 0 }) {
  const values = [grossQuantity, saleableQuantity, rejectedQuantity, lostQuantity].map(Number);
  if (values.some((v) => !Number.isFinite(v) || v < 0)) throw new Error("Harvest quantities must be finite and non-negative.");
  const [gross, saleable, rejected, lost] = values;
  const classified = saleable + rejected + lost;
  if (Math.abs(classified - gross) > 1e-3) throw new Error("Harvest balance mismatch: saleable + rejected + lost must equal gross.");
  return { grossQuantity: gross, saleableQuantity: saleable, rejectedQuantity: rejected, lostQuantity: lost };
}
function validateLossIncident(input) {
  const quantity = Number(input.quantityLost);
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("quantityLost must be greater than zero.");
  const stages = /* @__PURE__ */ new Set(["preharvest", "harvest", "on_farm_handling", "packing", "storage", "transport", "processing", "buyer_rejection"]);
  const causes = /* @__PURE__ */ new Set(["weather", "pest", "disease", "water", "labour", "handling", "quality", "storage", "transport", "market", "theft", "other"]);
  const inventoryImpacts = /* @__PURE__ */ new Set(["not_on_hand", "on_hand"]);
  if (!stages.has(input.stage)) throw new Error("Unsupported loss stage.");
  if (!causes.has(input.causeCategory)) throw new Error("Unsupported loss cause category.");
  const inventoryImpact = input.inventoryImpact || "not_on_hand";
  if (!inventoryImpacts.has(inventoryImpact)) throw new Error("Unsupported inventoryImpact.");
  return {
    quantityLost: quantity,
    stage: input.stage,
    causeCategory: input.causeCategory,
    causeDetail: String(input.causeDetail || "").trim(),
    inventoryImpact,
    unit: String(input.unit || "").trim(),
    estimatedValueLostMxn: input.estimatedValueLostMxn === void 0 || input.estimatedValueLostMxn === null ? null : Number(input.estimatedValueLostMxn),
    disposition: input.disposition || "unknown",
    evidenceUrl: input.evidenceUrl || null,
    correctiveAction: input.correctiveAction || null
  };
}
function validateAnimalHealthEvent(input) {
  const allowed3 = /* @__PURE__ */ new Set(["vaccination", "treatment", "veterinary_visit", "test_result", "reproductive_event", "mortality", "weight_check", "other"]);
  if (!allowed3.has(input.eventType)) throw new Error("Unsupported animal health event.");
  const withdrawalDays = input.withdrawalDays === void 0 || input.withdrawalDays === null || input.withdrawalDays === "" ? null : Number(input.withdrawalDays);
  if (withdrawalDays !== null && (!Number.isInteger(withdrawalDays) || withdrawalDays < 0)) throw new Error("withdrawalDays must be a non-negative integer.");
  if (input.eventType === "mortality" && !String(input.outcome || "").trim()) throw new Error("Mortality outcome is required.");
  return {
    eventType: input.eventType,
    withdrawalDays,
    productOrProcedure: input.productOrProcedure || null,
    activeIngredient: input.activeIngredient || null,
    dosage: input.dosage || null,
    batchNumber: input.batchNumber || null,
    veterinarianName: input.veterinarianName || null,
    professionalLicense: input.professionalLicense || null,
    diagnosisReference: input.diagnosisReference || null,
    outcome: input.outcome || null,
    evidenceUrl: input.evidenceUrl || null,
    notes: input.notes || null
  };
}
function validateLivestockMovement(input) {
  const allowed3 = /* @__PURE__ */ new Set(["not_checked", "pending", "validated_by_authority", "rejected", "expired"]);
  const officialStatus = input.officialStatus || "not_checked";
  if (!allowed3.has(officialStatus)) throw new Error("Invalid official movement status.");
  if (!input.origin || !input.destination || !input.movementReason) throw new Error("Origin, destination and movementReason are required.");
  if (officialStatus === "validated_by_authority" && !input.officialMovementReference && !input.sanitaryCertificateReference) {
    throw new Error("An official reference is required before marking an authority validation.");
  }
  return {
    origin: String(input.origin).trim(),
    destination: String(input.destination).trim(),
    movementReason: String(input.movementReason).trim(),
    officialSystem: input.officialSystem || null,
    officialMovementReference: input.officialMovementReference || null,
    sanitaryCertificateReference: input.sanitaryCertificateReference || null,
    officialStatus,
    evidenceUrl: input.evidenceUrl || null,
    notes: input.notes || null
  };
}
function validateSettlement(input) {
  const gross = Number(input.grossAmountMxn), deductions = Number(input.deductionsMxn || 0), logistics = Number(input.logisticsAmountMxn || 0);
  if (![gross, deductions, logistics].every(Number.isFinite) || gross < 0 || deductions < 0 || logistics < 0) throw new Error("Settlement amounts must be non-negative numbers.");
  const net = Number((gross - deductions - logistics).toFixed(2));
  if (net < 0) throw new Error("Deductions and logistics cannot exceed gross settlement.");
  return { grossAmountMxn: gross, deductionsMxn: deductions, logisticsAmountMxn: logistics, netAmountMxn: net };
}

// src/agri/operations-repository.mjs
var required = (v, name) => {
  const value = String(v ?? "").trim();
  if (!value) throw new Error(name + " is required.");
  return value;
};
async function createFieldSeason(client, input, tenantId, userId) {
  const area = Number(input.areaHectares);
  if (!Number.isFinite(area) || area <= 0) throw new Error("areaHectares must be positive.");
  const { rows } = await client.query(
    "INSERT INTO field_seasons(tenant_id,producer_id,site_id,season_code,crop,variety,cycle,production_system,area_hectares,irrigation_method,soil_type,planted_at,expected_harvest_start,expected_harvest_end,status) SELECT $1,p.id,s.id,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15 FROM producers p JOIN production_sites s ON s.producer_id=p.id AND s.tenant_id=p.tenant_id WHERE p.id=$2 AND s.id=$3 RETURNING *",
    [
      tenantId,
      input.producerId,
      input.siteId,
      required(input.seasonCode, "seasonCode"),
      required(input.crop, "crop"),
      input.variety || null,
      input.cycle || null,
      input.productionSystem || "open_field",
      area,
      input.irrigationMethod || null,
      input.soilType || null,
      input.plantedAt || null,
      input.expectedHarvestStart || null,
      input.expectedHarvestEnd || null,
      input.status || "planned"
    ]
  );
  if (!rows[0]) throw new Error("Producer or production site does not belong to this tenant.");
  await client.query("INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id) VALUES($1,$2,'created','field_season',$3)", [tenantId, userId, rows[0].id]);
  return rows[0];
}
async function createFieldObservation(client, input, tenantId, userId) {
  const { rows } = await client.query(
    "INSERT INTO field_observations(tenant_id,season_id,observation_type,rainfall_mm,min_temperature_c,max_temperature_c,soil_moisture_pct,irrigation_volume_m3,pest_or_symptom,severity,affected_area_pct,source_class,source_url,evidence_url,notes,actor_user_id) SELECT $1,s.id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16 FROM field_seasons s WHERE s.id=$2 RETURNING *",
    [
      tenantId,
      input.seasonId,
      required(input.observationType, "observationType"),
      input.rainfallMm ?? null,
      input.minTemperatureC ?? null,
      input.maxTemperatureC ?? null,
      input.soilMoisturePct ?? null,
      input.irrigationVolumeM3 ?? null,
      input.pestOrSymptom || null,
      input.severity ?? null,
      input.affectedAreaPct ?? null,
      input.sourceClass || "operator_report",
      input.sourceUrl || null,
      input.evidenceUrl || null,
      input.notes || null,
      userId
    ]
  );
  if (!rows[0]) throw new Error("Field season not found in this tenant.");
  return rows[0];
}
async function createInputTransaction(client, input, tenantId, userId) {
  const quantity = Number(input.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("quantity must be positive.");
  if (input.unitCostMxn !== void 0 && input.unitCostMxn !== null && Number(input.unitCostMxn) < 0) throw new Error("unitCostMxn cannot be negative.");
  const { rows } = await client.query(
    "INSERT INTO input_transactions(tenant_id,producer_id,site_id,input_id,transaction_type,quantity,unit,unit_cost_mxn,total_cost_mxn,supplier_name,supplier_document_ref,occurred_at,season_id,production_lot_id,applied_area_hectares,dosage,reentry_interval_hours,preharvest_interval_days,notes,actor_user_id) SELECT $1,p.id,$3,i.id,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::timestamptz,now()),$13,$14,$15,$16,$17,$18,$19,$20 FROM producers p JOIN input_catalog i ON i.id=$4 AND i.tenant_id=p.tenant_id WHERE p.id=$2 RETURNING *",
    [
      tenantId,
      input.producerId,
      input.siteId || null,
      input.inputId,
      required(input.transactionType, "transactionType"),
      quantity,
      required(input.unit, "unit"),
      input.unitCostMxn ?? null,
      input.totalCostMxn ?? null,
      input.supplierName || null,
      input.supplierDocumentRef || null,
      input.occurredAt || null,
      input.seasonId || null,
      input.productionLotId || null,
      input.appliedAreaHectares ?? null,
      input.dosage || null,
      input.reentryIntervalHours ?? null,
      input.preharvestIntervalDays ?? null,
      input.notes || null,
      userId
    ]
  );
  if (!rows[0]) throw new Error("Producer or input record not found in this tenant.");
  if (rows[0].transaction_type === "purchase" && Number(rows[0].total_cost_mxn) > 0) {
    await enqueueAccountingEvent(client, {
      sourceEventKey: "input_purchase:" + rows[0].id,
      sourceType: "input_transaction",
      sourceRecordId: rows[0].id,
      eventType: "agro.input_purchase",
      occurredAt: rows[0].occurred_at,
      transactionDate: rows[0].occurred_at,
      description: "Compra de insumos agr\xEDcolas o pecuarios",
      amountMxn: rows[0].total_cost_mxn,
      metadata: {
        sourceRecordType: "input_transaction",
        sourceRecordId: rows[0].id,
        producerId: rows[0].producer_id,
        inputId: rows[0].input_id,
        quantity: rows[0].quantity,
        unit: rows[0].unit,
        unitCostMxn: rows[0].unit_cost_mxn,
        supplierName: rows[0].supplier_name
      }
    }, tenantId);
  }
  return rows[0];
}
async function createHarvestEvent(client, input, tenantId, userId) {
  const balance = reconcileHarvest(input);
  const { rows } = await client.query(
    "SELECT id,available_quantity,unit FROM production_lots WHERE id=$1 FOR UPDATE",
    [input.productionLotId]
  );
  if (!rows[0]) throw new Error("Production lot not found in this tenant.");
  if (rows[0].unit !== input.unit) throw new Error("Harvest unit must match the production lot unit.");
  const { rows: created } = await client.query(
    "INSERT INTO harvest_events(tenant_id,production_lot_id,season_id,gross_quantity,saleable_quantity,rejected_quantity,lost_quantity,unit,harvest_method,crew_size,labour_cost_mxn,evidence_url,notes,actor_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *",
    [
      tenantId,
      input.productionLotId,
      input.seasonId || null,
      balance.grossQuantity,
      balance.saleableQuantity,
      balance.rejectedQuantity,
      balance.lostQuantity,
      input.unit,
      input.harvestMethod || null,
      input.crewSize ?? null,
      input.labourCostMxn ?? null,
      input.evidenceUrl || null,
      input.notes || null,
      userId
    ]
  );
  await client.query(
    "UPDATE production_lots SET actual_quantity=actual_quantity+$1,available_quantity=available_quantity+$2,status='harvested',harvested_at=COALESCE(harvested_at,current_date),updated_at=now() WHERE id=$3",
    [balance.grossQuantity, balance.saleableQuantity, input.productionLotId]
  );
  if (input.seasonId) {
    await client.query("UPDATE field_seasons SET status='harvesting',updated_at=now() WHERE id=$1", [input.seasonId]);
    await client.query(
      "UPDATE production_forecasts SET actual_quantity=(SELECT COALESCE(SUM(h.gross_quantity),0) FROM harvest_events h WHERE h.tenant_id=$2 AND h.season_id=$3),error_pct=CASE WHEN expected_quantity>0 THEN (((SELECT COALESCE(SUM(h.gross_quantity),0) FROM harvest_events h WHERE h.tenant_id=$2 AND h.season_id=$3)-expected_quantity)/expected_quantity)*100 ELSE NULL END WHERE tenant_id=$2 AND season_id=$3 AND id=(SELECT id FROM production_forecasts WHERE tenant_id=$2 AND season_id=$3 ORDER BY generated_at DESC LIMIT 1)",
      [balance.grossQuantity, tenantId, input.seasonId]
    );
  }
  await client.query(
    "INSERT INTO traceability_events(tenant_id,production_lot_id,event_type,payload,actor_user_id) VALUES($1,$2,'harvested',$3::jsonb,$4)",
    [tenantId, input.productionLotId, JSON.stringify(balance), userId]
  );
  return created[0];
}
async function recordLossIncident(client, rawInput, tenantId, userId) {
  const input = validateLossIncident(rawInput);
  const { rows: lotRows } = await client.query("SELECT * FROM production_lots WHERE id=$1 FOR UPDATE", [rawInput.productionLotId]);
  if (!lotRows[0]) throw new Error("Production lot not found in this tenant.");
  if (lotRows[0].unit !== input.unit) throw new Error("Loss unit must match the production lot unit.");
  if (input.inventoryImpact === "on_hand") {
    const available = Number(lotRows[0].available_quantity) - Number(lotRows[0].reserved_quantity);
    if (input.quantityLost > available) throw new Error("Loss exceeds unreserved on-hand inventory.");
    await client.query(
      "UPDATE production_lots SET available_quantity=available_quantity-$1,status=CASE WHEN available_quantity-$1=0 THEN 'lost' ELSE status END,updated_at=now() WHERE id=$2",
      [input.quantityLost, rawInput.productionLotId]
    );
  }
  const { rows } = await client.query(
    "INSERT INTO loss_incidents(tenant_id,production_lot_id,harvest_event_id,stage,cause_category,cause_detail,quantity_lost,unit,estimated_value_lost_mxn,disposition,inventory_impact,evidence_url,corrective_action,actor_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *",
    [
      tenantId,
      rawInput.productionLotId,
      rawInput.harvestEventId || null,
      input.stage,
      input.causeCategory,
      input.causeDetail,
      input.quantityLost,
      input.unit,
      input.estimatedValueLostMxn,
      input.disposition,
      input.inventoryImpact,
      input.evidenceUrl,
      input.correctiveAction,
      userId
    ]
  );
  await client.query(
    "INSERT INTO traceability_events(tenant_id,production_lot_id,event_type,payload,actor_user_id) VALUES($1,$2,'loss_recorded',$3::jsonb,$4)",
    [tenantId, rawInput.productionLotId, JSON.stringify({ lossIncidentId: rows[0].id, quantityLost: input.quantityLost, stage: input.stage, cause: input.causeCategory, inventoryImpact: input.inventoryImpact }), userId]
  );
  if (Number(input.estimatedValueLostMxn) > 0) {
    await enqueueAccountingEvent(client, {
      sourceEventKey: "loss_incident:" + rows[0].id,
      sourceType: "loss_incident",
      sourceRecordId: rows[0].id,
      eventType: "agro.loss_recorded",
      occurredAt: rows[0].occurred_at,
      transactionDate: rows[0].occurred_at,
      description: "Merma registrada en operaci\xF3n productiva",
      amountMxn: input.estimatedValueLostMxn,
      metadata: {
        sourceRecordType: "loss_incident",
        sourceRecordId: rows[0].id,
        productionLotId: rawInput.productionLotId,
        stage: input.stage,
        causeCategory: input.causeCategory,
        quantityLost: input.quantityLost,
        unit: input.unit,
        disposition: input.disposition
      }
    }, tenantId);
  }
  return rows[0];
}
async function generateYieldForecast(client, seasonId, tenantId, userId) {
  const target = await client.query(
    "SELECT fs.*,ps.municipality,ps.state FROM field_seasons fs JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id WHERE fs.id=$1",
    [seasonId]
  );
  if (!target.rows[0]) return null;
  const season = target.rows[0];
  const historical = await client.query(
    "SELECT fs.id,fs.area_hectares,SUM(CASE WHEN h.unit='kg' THEN h.gross_quantity WHEN h.unit='ton' THEN h.gross_quantity*1000 ELSE NULL END) AS gross_kg FROM field_seasons fs JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id JOIN harvest_events h ON h.season_id=fs.id AND h.tenant_id=fs.tenant_id WHERE fs.status='closed' AND lower(fs.crop)=lower($1) AND fs.production_system=$2 AND lower(ps.municipality)=lower($3) AND lower(ps.state)=lower($4) AND fs.cycle IS NOT DISTINCT FROM $5 AND fs.irrigation_method IS NOT DISTINCT FROM $6 AND fs.soil_type IS NOT DISTINCT FROM $7 GROUP BY fs.id,fs.area_hectares HAVING COUNT(*) FILTER (WHERE h.unit NOT IN ('kg','ton'))=0",
    [season.crop, season.production_system, season.municipality, season.state, season.cycle, season.irrigation_method, season.soil_type]
  );
  const yields = historical.rows.map((row) => Number(row.gross_kg) / Number(row.area_hectares)).filter((v) => Number.isFinite(v) && v > 0);
  const forecast = buildYieldBaseline({
    areaHectares: season.area_hectares,
    historicalYieldsKgHa: yields,
    currentCrop: season.crop,
    productionSystem: season.production_system,
    minimumCycles: 5
  });
  const insert = await client.query(
    "INSERT INTO production_forecasts(tenant_id,season_id,forecast_type,method,model_version,expected_quantity,lower_quantity,upper_quantity,unit,data_coverage_score,calibration_status,sample_cycles,source_refs,assumptions) VALUES($1,$2,'yield_baseline',$3,$4,$5,$6,$7,'kg',$8,$9,$10,$11::jsonb,$12::jsonb) RETURNING *",
    [
      tenantId,
      seasonId,
      forecast.method,
      forecast.modelVersion,
      forecast.expectedQuantityKg ?? null,
      forecast.lowerQuantityKg ?? null,
      forecast.upperQuantityKg ?? null,
      Math.min(100, Math.round(yields.length / 5 * 100)),
      forecast.status === "exploratory" ? "exploratory" : "insufficient_data",
      yields.length,
      JSON.stringify([{ source: "tenant_harvest_history", municipality: season.municipality, crop: season.crop }]),
      JSON.stringify({ explanation: forecast.explanation || "Historical observations are not yet sufficient." })
    ]
  );
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'generated','production_forecast',$3,$4::jsonb)",
    [tenantId, userId, insert.rows[0].id, JSON.stringify({ status: forecast.status, sampleCycles: yields.length })]
  );
  return { ...insert.rows[0], forecastStatus: forecast.status, explanation: forecast.explanation };
}
async function createAnimal(client, input, tenantId) {
  const { rows } = await client.query(
    "INSERT INTO livestock_animals(tenant_id,producer_id,production_lot_id,official_identifier,official_identifier_system,species,sex,breed,birth_date,origin_location,current_location,weight_kg,identification_evidence_url) SELECT $1,p.id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13 FROM producers p WHERE p.id=$2 RETURNING *",
    [
      tenantId,
      input.producerId,
      input.productionLotId || null,
      input.officialIdentifier || null,
      input.officialIdentifierSystem || null,
      required(input.species, "species"),
      input.sex || "unknown",
      input.breed || null,
      input.birthDate || null,
      input.originLocation || null,
      input.currentLocation || null,
      input.weightKg ?? null,
      input.identificationEvidenceUrl || null
    ]
  );
  if (!rows[0]) throw new Error("Producer not found in this tenant.");
  return rows[0];
}
async function createAnimalHealthEvent(client, animalId, rawInput, tenantId, userId) {
  const input = validateAnimalHealthEvent(rawInput);
  const { rows } = await client.query(
    "INSERT INTO livestock_health_events(tenant_id,animal_id,event_type,product_or_procedure,active_ingredient,dosage,batch_number,withdrawal_days,veterinarian_name,professional_license,diagnosis_reference,outcome,evidence_url,notes,actor_user_id) SELECT $1,a.id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15 FROM livestock_animals a WHERE a.id=$2 RETURNING *",
    [
      tenantId,
      animalId,
      input.eventType,
      input.productOrProcedure,
      input.activeIngredient,
      input.dosage,
      input.batchNumber,
      input.withdrawalDays,
      input.veterinarianName,
      input.professionalLicense,
      input.diagnosisReference,
      input.outcome,
      input.evidenceUrl,
      input.notes,
      userId
    ]
  );
  if (!rows[0]) throw new Error("Animal not found in this tenant.");
  return rows[0];
}
async function createAnimalMovement(client, animalId, rawInput, tenantId, userId) {
  const input = validateLivestockMovement(rawInput);
  const { rows } = await client.query(
    "INSERT INTO livestock_movements(tenant_id,animal_id,origin,destination,movement_reason,official_system,official_movement_reference,sanitary_certificate_reference,official_status,evidence_url,notes,actor_user_id) SELECT $1,a.id,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12 FROM livestock_animals a WHERE a.id=$2 RETURNING *",
    [
      tenantId,
      animalId,
      input.origin,
      input.destination,
      input.movementReason,
      input.officialSystem,
      input.officialMovementReference,
      input.sanitaryCertificateReference,
      input.officialStatus,
      input.evidenceUrl,
      input.notes,
      userId
    ]
  );
  if (!rows[0]) throw new Error("Animal not found in this tenant.");
  await client.query("UPDATE livestock_animals SET current_location=$1,updated_at=now() WHERE id=$2", [input.destination, animalId]);
  return rows[0];
}
async function createQualityInspection(client, input, tenantId, userId) {
  const { rows } = await client.query(
    "INSERT INTO quality_inspections(tenant_id,production_lot_id,inspection_stage,grade,moisture_pct,temperature_c,brix,size_spec,defects,accepted_quantity,rejected_quantity,evidence_url,inspector,notes,actor_user_id) SELECT $1,l.id,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15 FROM production_lots l WHERE l.id=$2 RETURNING *",
    [
      tenantId,
      input.productionLotId,
      required(input.inspectionStage, "inspectionStage"),
      input.grade ?? null,
      input.moisturePct ?? null,
      input.temperatureC ?? null,
      input.brix ?? null,
      input.sizeSpec || null,
      JSON.stringify(input.defects || []),
      input.acceptedQuantity ?? null,
      input.rejectedQuantity ?? null,
      input.evidenceUrl || null,
      input.inspector || null,
      input.notes || null,
      userId
    ]
  );
  if (!rows[0]) throw new Error("Production lot not found in this tenant.");
  return rows[0];
}
async function createRegulatoryDocument(client, input, tenantId, userId) {
  const { rows } = await client.query(
    "INSERT INTO regulatory_documents(tenant_id,entity_type,entity_id,document_type,authority_name,external_reference,issued_at,valid_until,verification_status,evidence_url,notes,reviewed_by,reviewed_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'pending',$9,$10,NULL,NULL) RETURNING *",
    [
      tenantId,
      required(input.entityType, "entityType"),
      input.entityId,
      required(input.documentType, "documentType"),
      input.authorityName || null,
      input.externalReference || null,
      input.issuedAt || null,
      input.validUntil || null,
      input.evidenceUrl || null,
      input.notes || null
    ]
  );
  return rows[0];
}
async function createCarrier(client, input, tenantId) {
  const { rows } = await client.query(
    "INSERT INTO carrier_profiles(tenant_id,legal_name,contact_name,phone,email,service_regions,vehicle_types,cold_chain_capable,insurance_reference,operating_permits,evidence_url) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10::jsonb,$11) RETURNING *",
    [
      tenantId,
      required(input.legalName, "legalName"),
      input.contactName || null,
      input.phone || null,
      input.email || null,
      JSON.stringify(input.serviceRegions || []),
      JSON.stringify(input.vehicleTypes || []),
      input.coldChainCapable === true,
      input.insuranceReference || null,
      JSON.stringify(input.operatingPermits || []),
      input.evidenceUrl || null
    ]
  );
  return rows[0];
}
async function createFreightQuote(client, input, tenantId) {
  const { rows } = await client.query(
    "INSERT INTO freight_quotes(tenant_id,carrier_id,order_id,origin,destination,commodity,quantity,unit,quoted_price_mxn,expected_pickup_at,estimated_arrival_at,cold_chain_required,quote_valid_until,evidence_url) SELECT $1,c.id,$3,$4::jsonb,$5::jsonb,$6,$7,$8,$9,$10,$11,$12,$13,$14 FROM carrier_profiles c WHERE c.id=$2 AND c.verification_status='verified' RETURNING *",
    [
      tenantId,
      input.carrierId,
      input.orderId || null,
      JSON.stringify(input.origin || {}),
      JSON.stringify(input.destination || {}),
      required(input.commodity, "commodity"),
      input.quantity,
      required(input.unit, "unit"),
      input.quotedPriceMxn,
      input.expectedPickupAt || null,
      input.estimatedArrivalAt || null,
      input.coldChainRequired === true,
      input.quoteValidUntil || null,
      input.evidenceUrl || null
    ]
  );
  if (!rows[0]) throw new Error("Only verified carriers can quote freight.");
  return rows[0];
}
async function createCommercialSettlement(client, input, tenantId) {
  const settlement = validateSettlement(input);
  const { rows } = await client.query(
    "INSERT INTO commercial_settlements(tenant_id,order_id,gross_amount_mxn,deductions_mxn,logistics_amount_mxn,net_amount_mxn,payment_reference,payment_method,status,due_at,evidence_url,notes) SELECT $1,o.id,$3,$4,$5,$6,$7,$8,'pending',$9,$10,$11 FROM orders o WHERE o.id=$2 RETURNING *",
    [
      tenantId,
      input.orderId,
      settlement.grossAmountMxn,
      settlement.deductionsMxn,
      settlement.logisticsAmountMxn,
      settlement.netAmountMxn,
      input.paymentReference || null,
      input.paymentMethod || null,
      input.dueAt || null,
      input.evidenceUrl || null,
      input.notes || null
    ]
  );
  if (!rows[0]) throw new Error("Order not found in this tenant.");
  return rows[0];
}
async function listOperationalRisks(client) {
  const { rows } = await client.query(
    "SELECT l.id,l.lot_code,l.commodity,l.production_kind,l.available_quantity,l.reserved_quantity,p.display_name AS producer_name,a.risk_score,a.risk_level,a.exposed_quantity,a.assessed_at,a.recommended_actions FROM loss_assessments a JOIN production_lots l ON l.id=a.production_lot_id AND l.tenant_id=a.tenant_id JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id WHERE a.id=(SELECT a2.id FROM loss_assessments a2 WHERE a2.tenant_id=a.tenant_id AND a2.production_lot_id=a.production_lot_id ORDER BY a2.assessed_at DESC LIMIT 1) AND a.risk_level IN ('high','critical') ORDER BY a.risk_score DESC LIMIT 100"
  );
  return rows;
}
async function listLossIncidents(client) {
  const { rows } = await client.query(
    "SELECT li.*,l.commodity,l.lot_code FROM loss_incidents li JOIN production_lots l ON l.id=li.production_lot_id AND l.tenant_id=li.tenant_id ORDER BY li.occurred_at DESC LIMIT 200"
  );
  return rows;
}
async function createInputCatalogItem(client, input, tenantId) {
  const { rows } = await client.query(
    "INSERT INTO input_catalog(tenant_id,name,category,unit,active_ingredient,registration_reference) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
    [
      tenantId,
      required(input.name, "name"),
      required(input.category, "category"),
      required(input.unit, "unit"),
      input.activeIngredient || null,
      input.registrationReference || null
    ]
  );
  return rows[0];
}
async function listInputCatalog(client) {
  const { rows } = await client.query("SELECT * FROM input_catalog ORDER BY category,name LIMIT 500");
  return rows;
}
async function createStorageAsset(client, input, tenantId) {
  const { rows } = await client.query(
    "INSERT INTO storage_assets(tenant_id,site_id,name,storage_type,capacity,unit,min_temperature_c,max_temperature_c,evidence_url) SELECT $1,s.id,$3,$4,$5,$6,$7,$8,$9 FROM production_sites s WHERE s.id=$2 RETURNING *",
    [
      tenantId,
      input.siteId || null,
      required(input.name, "name"),
      required(input.storageType, "storageType"),
      input.capacity ?? null,
      input.unit || null,
      input.minTemperatureC ?? null,
      input.maxTemperatureC ?? null,
      input.evidenceUrl || null
    ]
  );
  if (!rows[0]) {
    if (input.siteId) throw new Error("Production site not found in this tenant.");
    const standalone = await client.query(
      "INSERT INTO storage_assets(tenant_id,name,storage_type,capacity,unit,min_temperature_c,max_temperature_c,evidence_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [
        tenantId,
        required(input.name, "name"),
        required(input.storageType, "storageType"),
        input.capacity ?? null,
        input.unit || null,
        input.minTemperatureC ?? null,
        input.maxTemperatureC ?? null,
        input.evidenceUrl || null
      ]
    );
    return standalone.rows[0];
  }
  return rows[0];
}
async function createInventoryMovement(client, input, tenantId, userId) {
  const quantity = Number(input.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("quantity must be positive.");
  const allowed3 = /* @__PURE__ */ new Set(["received", "stored", "moved", "adjustment"]);
  if (!allowed3.has(input.movementType)) throw new Error("Manual inventory movement must be received, stored, moved or adjustment. Reservations, sales and losses use their controlled workflows.");
  const lot = await client.query("SELECT * FROM production_lots WHERE id=$1 FOR UPDATE", [input.productionLotId]);
  if (!lot.rows[0]) throw new Error("Production lot not found in this tenant.");
  if (lot.rows[0].unit !== input.unit) throw new Error("Movement unit must match the production lot unit.");
  if (input.movementType === "received") {
    await client.query("UPDATE production_lots SET available_quantity=available_quantity+$1,status='stored',updated_at=now() WHERE id=$2", [quantity, input.productionLotId]);
  }
  if (input.movementType === "adjustment") {
    const direction = input.direction;
    if (!["increase", "decrease"].includes(direction)) throw new Error("Inventory adjustment requires direction increase or decrease.");
    if (direction === "decrease") {
      const free = Number(lot.rows[0].available_quantity) - Number(lot.rows[0].reserved_quantity);
      if (quantity > free) throw new Error("Adjustment cannot reduce reserved inventory.");
      await client.query("UPDATE production_lots SET available_quantity=available_quantity-$1,updated_at=now() WHERE id=$2", [quantity, input.productionLotId]);
    } else {
      await client.query("UPDATE production_lots SET available_quantity=available_quantity+$1,updated_at=now() WHERE id=$2", [quantity, input.productionLotId]);
    }
  }
  if (input.storageAssetId) {
    const asset = await client.query("SELECT id,site_id FROM storage_assets WHERE id=$1 AND active=true", [input.storageAssetId]);
    if (!asset.rows[0]) throw new Error("Active storage asset not found in this tenant.");
  }
  const { rows } = await client.query(
    "INSERT INTO inventory_movements(tenant_id,production_lot_id,storage_asset_id,movement_type,quantity,unit,reference_type,reference_id,from_location,to_location,evidence_url,notes,actor_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *",
    [
      tenantId,
      input.productionLotId,
      input.storageAssetId || null,
      input.movementType,
      quantity,
      input.unit,
      input.referenceType || null,
      input.referenceId || null,
      input.fromLocation || null,
      input.toLocation || null,
      input.evidenceUrl || null,
      input.notes || null,
      userId
    ]
  );
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'inventory_movement','production_lot',$3,$4::jsonb)",
    [tenantId, userId, input.productionLotId, JSON.stringify({ movementType: input.movementType, quantity, unit: input.unit, direction: input.direction || null })]
  );
  return rows[0];
}
async function listInventoryMovements(client, lotId) {
  const values = [];
  let where = "";
  if (lotId) {
    values.push(lotId);
    where = "WHERE m.production_lot_id=$1";
  }
  const { rows } = await client.query(
    "SELECT m.*,l.lot_code,l.commodity,sa.name AS storage_asset_name FROM inventory_movements m JOIN production_lots l ON l.id=m.production_lot_id AND l.tenant_id=m.tenant_id LEFT JOIN storage_assets sa ON sa.id=m.storage_asset_id AND sa.tenant_id=m.tenant_id " + where + " ORDER BY m.occurred_at DESC LIMIT 300",
    values
  );
  return rows;
}
async function recordSettlementPayment(client, input, tenantId, userId) {
  const amount = Number(input.amountMxn);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("amountMxn must be greater than zero.");
  const settlement = await client.query("SELECT * FROM commercial_settlements WHERE id=$1 FOR UPDATE", [input.settlementId]);
  if (!settlement.rows[0]) throw new Error("Settlement not found in this tenant.");
  if (["disputed", "refunded"].includes(settlement.rows[0].status)) throw new Error("Cannot record payment against a disputed or refunded settlement.");
  const prior = await client.query(
    "SELECT COALESCE(SUM(amount_mxn),0)::numeric AS paid FROM settlement_payments WHERE settlement_id=$1 AND status='confirmed'",
    [input.settlementId]
  );
  const paid = Number(prior.rows[0].paid);
  const net = Number(settlement.rows[0].net_amount_mxn);
  if (paid + amount > net + 5e-3) throw new Error("Payment exceeds remaining settlement balance.");
  const { rows } = await client.query(
    "INSERT INTO settlement_payments(tenant_id,settlement_id,amount_mxn,payment_reference,payment_method,evidence_url,status,recorded_by,notes) VALUES($1,$2,$3,$4,$5,$6,'confirmed',$7,$8) RETURNING *",
    [
      tenantId,
      input.settlementId,
      amount,
      input.paymentReference || null,
      input.paymentMethod || null,
      input.evidenceUrl || null,
      userId,
      input.notes || null
    ]
  );
  const total = paid + amount;
  const status = total >= net - 5e-3 ? "paid" : "partially_paid";
  await client.query(
    "UPDATE commercial_settlements SET status=$1,settled_at=CASE WHEN $1='paid' THEN now() ELSE settled_at END,payment_reference=COALESCE($2,payment_reference),payment_method=COALESCE($3,payment_method),evidence_url=COALESCE($4,evidence_url) WHERE id=$5",
    [status, input.paymentReference || null, input.paymentMethod || null, input.evidenceUrl || null, input.settlementId]
  );
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'settlement_payment','commercial_settlement',$3,$4::jsonb)",
    [tenantId, userId, input.settlementId, JSON.stringify({ paymentId: rows[0].id, amountMxn: amount, paidTotal: total, remainingMxn: Math.max(0, net - total), status })]
  );
  return { payment: rows[0], status, paidTotalMxn: total, remainingMxn: Math.max(0, net - total) };
}
async function listOfficialProductionStatistics(client, { sourceCode, commodity, year, municipality, limit: limit2 = 100 } = {}) {
  const filters = [];
  const values = [];
  for (const [field, value] of [["source_code", sourceCode], ["commodity_name", commodity], ["reference_year", year], ["municipality_name", municipality]]) {
    if (value !== void 0 && value !== null && value !== "") {
      values.push(value);
      filters.push(field + "=$" + values.length);
    }
  }
  values.push(Math.max(1, Math.min(500, Number(limit2) || 100)));
  const { rows } = await client.query(
    "SELECT * FROM official_production_statistics " + (filters.length ? "WHERE " + filters.join(" AND ") : "") + " ORDER BY reference_year DESC,commodity_name LIMIT $" + values.length,
    values
  );
  return rows;
}

// src/agri/operations-http.mjs
var writeRoles2 = /* @__PURE__ */ new Set(["owner", "admin", "operator"]);
var adminRoles2 = /* @__PURE__ */ new Set(["owner", "admin"]);
var uuid3 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var fail = (send3, res, status, message) => send3(res, status, { error: message });
function allow2(identity, roles, send3, res) {
  if (!roles.has(identity.role)) {
    fail(send3, res, 403, "Insufficient tenant role.");
    return false;
  }
  return true;
}
async function handleAgriOperationsApi({ method, path, client, identity, readBody: readBody2, req, send: send3, res }) {
  if (method === "GET" && path === "/api/v1/loss-alerts") {
    return send3(res, 200, { alerts: await listOperationalRisks(client) });
  }
  if (method === "GET" && path === "/api/v1/loss-incidents") {
    return send3(res, 200, { incidents: await listLossIncidents(client) });
  }
  if (method === "POST" && path === "/api/v1/field-seasons") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { season: await createFieldSeason(client, await readBody2(req), identity.tenantId, identity.userId) });
  }
  if (method === "POST" && path === "/api/v1/field-observations") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { observation: await createFieldObservation(client, await readBody2(req), identity.tenantId, identity.userId) });
  }
  if (method === "POST" && path === "/api/v1/input-transactions") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { transaction: await createInputTransaction(client, await readBody2(req), identity.tenantId, identity.userId) });
  }
  if (method === "GET" && path === "/api/v1/harvest-scenarios") {
    return send3(res, 200, { scenarios: await listHarvestScenarios(client) });
  }
  if (method === "POST" && path === "/api/v1/harvest-scenarios") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { scenario: await createHarvestScenario(client, await readBody2(req), identity.tenantId, identity.userId) });
  }
  if (method === "POST" && path === "/api/v1/harvest-events") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { harvest: await createHarvestEvent(client, await readBody2(req), identity.tenantId, identity.userId) });
  }
  if (method === "POST" && path === "/api/v1/loss-incidents") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { incident: await recordLossIncident(client, await readBody2(req), identity.tenantId, identity.userId) });
  }
  const forecast = path.match(/^\/api\/v1\/field-seasons\/([0-9a-f-]+)\/forecast$/);
  if (method === "POST" && forecast) {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    if (!uuid3.test(forecast[1])) return fail(send3, res, 400, "Invalid field season ID."), true;
    const result = await generateYieldForecast(client, forecast[1], identity.tenantId, identity.userId);
    if (!result) return fail(send3, res, 404, "Field season not found."), true;
    return send3(res, 200, { forecast: result });
  }
  if (method === "POST" && path === "/api/v1/animals") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { animal: await createAnimal(client, await readBody2(req), identity.tenantId) });
  }
  const health2 = path.match(/^\/api\/v1\/animals\/([0-9a-f-]+)\/health-events$/);
  if (method === "POST" && health2) {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    if (!uuid3.test(health2[1])) return fail(send3, res, 400, "Invalid animal ID."), true;
    return send3(res, 201, { event: await createAnimalHealthEvent(client, health2[1], await readBody2(req), identity.tenantId, identity.userId) });
  }
  const movement = path.match(/^\/api\/v1\/animals\/([0-9a-f-]+)\/movements$/);
  if (method === "POST" && movement) {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    if (!uuid3.test(movement[1])) return fail(send3, res, 400, "Invalid animal ID."), true;
    const input = await readBody2(req);
    if (input.officialStatus === "validated_by_authority") return fail(send3, res, 403, "Authority-validated status can only be assigned through the admin review endpoint."), true;
    return send3(res, 201, { movement: await createAnimalMovement(client, movement[1], input, identity.tenantId, identity.userId) });
  }
  const reviewMovement = path.match(/^\/api\/v1\/livestock-movements\/([0-9a-f-]+)\/authority-review$/);
  if (method === "PATCH" && reviewMovement) {
    if (!allow2(identity, adminRoles2, send3, res)) return true;
    if (!uuid3.test(reviewMovement[1])) return fail(send3, res, 400, "Invalid movement ID."), true;
    const input = await readBody2(req);
    if (input.status !== "validated_by_authority" && input.status !== "rejected") return fail(send3, res, 400, "Review status must be validated_by_authority or rejected."), true;
    if (!input.evidenceConfirmed || !input.officialMovementReference) return fail(send3, res, 400, "Original authority record and official movement reference must be checked."), true;
    const { rows } = await client.query(
      "UPDATE livestock_movements SET official_status=$1,official_movement_reference=$2,sanitary_certificate_reference=COALESCE($3,sanitary_certificate_reference),evidence_url=COALESCE($4,evidence_url),notes=COALESCE(notes,'') || CASE WHEN $5='' THEN '' ELSE E'\\nAuthority review: '||$5 END WHERE id=$6 RETURNING *",
      [input.status, input.officialMovementReference, input.sanitaryCertificateReference || null, input.evidenceUrl || null, String(input.reviewNote || "").slice(0, 1500), reviewMovement[1]]
    );
    if (!rows[0]) return fail(send3, res, 404, "Livestock movement not found."), true;
    await client.query(
      "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'authority_review','livestock_movement',$3,$4::jsonb)",
      [identity.tenantId, identity.userId, reviewMovement[1], JSON.stringify({ status: input.status, officialMovementReference: input.officialMovementReference })]
    );
    return send3(res, 200, { movement: rows[0] });
  }
  if (method === "POST" && path === "/api/v1/quality-inspections") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { inspection: await createQualityInspection(client, await readBody2(req), identity.tenantId, identity.userId) });
  }
  if (method === "POST" && path === "/api/v1/regulatory-documents") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { document: await createRegulatoryDocument(client, await readBody2(req), identity.tenantId, identity.userId) });
  }
  const reviewDocument = path.match(/^\/api\/v1\/regulatory-documents\/([0-9a-f-]+)\/review$/);
  if (method === "PATCH" && reviewDocument) {
    if (!allow2(identity, adminRoles2, send3, res)) return true;
    if (!uuid3.test(reviewDocument[1])) return fail(send3, res, 400, "Invalid document ID."), true;
    const input = await readBody2(req);
    if (!["verified", "rejected", "pending"].includes(input.status)) return fail(send3, res, 400, "Status must be verified, rejected or pending."), true;
    if (input.status === "verified" && !input.evidenceConfirmed) return fail(send3, res, 400, "Set evidenceConfirmed=true only after checking the original document."), true;
    const { rows } = await client.query(
      "UPDATE regulatory_documents SET verification_status=$1,notes=COALESCE(notes,'') || CASE WHEN $2='' THEN '' ELSE E'\\nReview: '||$2 END,reviewed_by=$3,reviewed_at=now() WHERE id=$4 RETURNING *",
      [input.status, String(input.reviewNote || "").slice(0, 1500), identity.userId, reviewDocument[1]]
    );
    if (!rows[0]) return fail(send3, res, 404, "Regulatory document not found."), true;
    return send3(res, 200, { document: rows[0] });
  }
  if (method === "GET" && path === "/api/v1/inputs") {
    return send3(res, 200, { inputs: await listInputCatalog(client) });
  }
  if (method === "POST" && path === "/api/v1/inputs") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { input: await createInputCatalogItem(client, await readBody2(req), identity.tenantId) });
  }
  if (method === "POST" && path === "/api/v1/storage-assets") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { storageAsset: await createStorageAsset(client, await readBody2(req), identity.tenantId) });
  }
  if (method === "GET" && path === "/api/v1/inventory-movements") {
    return send3(res, 200, { movements: await listInventoryMovements(client, new URLSearchParams(req.url?.split("?")[1] || "").get("lotId") || void 0) });
  }
  if (method === "POST" && path === "/api/v1/inventory-movements") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { movement: await createInventoryMovement(client, await readBody2(req), identity.tenantId, identity.userId) });
  }
  if (method === "POST" && path === "/api/v1/settlement-payments") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, await recordSettlementPayment(client, await readBody2(req), identity.tenantId, identity.userId));
  }
  if (method === "POST" && path === "/api/v1/carriers") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { carrier: await createCarrier(client, await readBody2(req), identity.tenantId) });
  }
  const reviewCarrier = path.match(/^\/api\/v1\/carriers\/([0-9a-f-]+)\/verify$/);
  if (method === "PATCH" && reviewCarrier) {
    if (!allow2(identity, adminRoles2, send3, res)) return true;
    if (!uuid3.test(reviewCarrier[1])) return fail(send3, res, 400, "Invalid carrier ID."), true;
    const input = await readBody2(req);
    if (!input.evidenceConfirmed || !input.evidenceUrl) return fail(send3, res, 400, "Original carrier evidence must be checked and referenced."), true;
    const { rows } = await client.query(
      "UPDATE carrier_profiles SET verification_status='verified',evidence_url=$1,updated_at=now() WHERE id=$2 RETURNING *",
      [String(input.evidenceUrl).slice(0, 1e3), reviewCarrier[1]]
    );
    if (!rows[0]) return fail(send3, res, 404, "Carrier not found."), true;
    return send3(res, 200, { carrier: rows[0] });
  }
  if (method === "POST" && path === "/api/v1/freight-quotes") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { quote: await createFreightQuote(client, await readBody2(req), identity.tenantId) });
  }
  if (method === "POST" && path === "/api/v1/settlements") {
    if (!allow2(identity, writeRoles2, send3, res)) return true;
    return send3(res, 201, { settlement: await createCommercialSettlement(client, await readBody2(req), identity.tenantId) });
  }
  return false;
}

// src/agri/predictive/http.mjs
import { readFile } from "node:fs/promises";

// src/agri/predictive/models.mjs
var DAY_MS = 864e5;
var clamp2 = (value, min, max) => Math.max(min, Math.min(max, value));
var average = (values) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
var quantile = (values, q) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position), upper = Math.ceil(position);
  return lower === upper ? sorted[lower] : sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
};
var validNumber = (value) => Number.isFinite(Number(value)) && value !== null && value !== void 0;
var toUtcDate = (value) => /* @__PURE__ */ new Date(String(value) + "T00:00:00Z");
var dayOfYear = (date) => Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / DAY_MS);
function saturationVapourPressure(tempC) {
  return 0.6108 * Math.exp(17.27 * tempC / (tempC + 237.3));
}
function extraterrestrialRadiation(latitudeDegrees, day) {
  const latitude = latitudeDegrees * Math.PI / 180;
  const inverseDistance = 1 + 0.033 * Math.cos(2 * Math.PI * day / 365);
  const solarDeclination = 0.409 * Math.sin(2 * Math.PI * day / 365 - 1.39);
  const sunsetAngle = Math.acos(clamp2(-Math.tan(latitude) * Math.tan(solarDeclination), -1, 1));
  const gsc = 0.082;
  return 24 * 60 / Math.PI * gsc * inverseDistance * (sunsetAngle * Math.sin(latitude) * Math.sin(solarDeclination) + Math.cos(latitude) * Math.cos(solarDeclination) * Math.sin(sunsetAngle));
}
function calculateFao56Et0(day, latitude, elevationM) {
  const tmax = Number(day.temperatureMaxC), tmin = Number(day.temperatureMinC);
  const tmean = validNumber(day.temperatureMeanC) ? Number(day.temperatureMeanC) : (tmax + tmin) / 2;
  const rh = Number(day.relativeHumidityPct), wind = Number(day.windSpeed2mMs);
  const rs = Number(day.solarRadiationMjm2);
  if (![tmax, tmin, tmean, rh, wind, rs, latitude, elevationM].every(Number.isFinite)) return null;
  if (tmax < tmin || rh < 0 || rh > 100 || wind < 0 || rs < 0) return null;
  const pressure = 101.3 * Math.pow((293 - 65e-4 * elevationM) / 293, 5.26);
  const psychrometric = 665e-6 * pressure;
  const es = (saturationVapourPressure(tmax) + saturationVapourPressure(tmin)) / 2;
  const ea = es * rh / 100;
  const delta = 4098 * saturationVapourPressure(tmean) / Math.pow(tmean + 237.3, 2);
  const ra = extraterrestrialRadiation(latitude, dayOfYear(toUtcDate(day.date)));
  const rso = (0.75 + 2e-5 * elevationM) * ra;
  const rns = 0.77 * rs;
  const cloudFactor = rso > 0 ? clamp2(1.35 * rs / rso - 0.35, 0.05, 1) : 0.05;
  const sigma = 4903e-12;
  const tmaxK = tmax + 273.16, tminK = tmin + 273.16;
  const rnl = sigma * ((Math.pow(tmaxK, 4) + Math.pow(tminK, 4)) / 2) * (0.34 - 0.14 * Math.sqrt(Math.max(ea, 0))) * cloudFactor;
  const rn = rns - rnl;
  const numerator = 0.408 * delta * rn + psychrometric * (900 / (tmean + 273)) * wind * (es - ea);
  const denominator = delta + psychrometric * (1 + 0.34 * wind);
  const result = numerator / denominator;
  return Number.isFinite(result) ? Math.max(0, result) : null;
}
function deriveDaily(record, location) {
  const date = toUtcDate(record.date);
  if (Number.isNaN(date.getTime())) return null;
  const rain = validNumber(record.precipitationMm) ? Number(record.precipitationMm) : null;
  const tmax = validNumber(record.temperatureMaxC) ? Number(record.temperatureMaxC) : null;
  const tmin = validNumber(record.temperatureMinC) ? Number(record.temperatureMinC) : null;
  const tmean = validNumber(record.temperatureMeanC) ? Number(record.temperatureMeanC) : tmax !== null && tmin !== null ? (tmax + tmin) / 2 : null;
  const eto = calculateFao56Et0(record, location.latitude, location.elevationM);
  return {
    date: record.date,
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    precipitationMm: rain,
    temperatureMeanC: tmean,
    temperatureMaxC: tmax,
    temperatureMinC: tmin,
    et0Mm: eto,
    gddBase10: tmean === null ? null : Math.max(0, tmean - 10),
    hotDay35: tmax === null ? null : tmax >= 35,
    frostDay0: tmin === null ? null : tmin <= 0
  };
}
function deriveRegionalClimateRows2(records, location) {
  if (!Array.isArray(records)) throw new Error("records must be an array.");
  if (!location || !Number.isFinite(Number(location.latitude)) || !Number.isFinite(Number(location.elevationM))) {
    throw new Error("A valid climate location with latitude and elevation is required.");
  }
  return records.map((record) => deriveDaily(record, location)).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
}
function summarizeWindow(rows) {
  const rain = rows.map((x) => x.precipitationMm).filter(Number.isFinite);
  const et0 = rows.map((x) => x.et0Mm).filter(Number.isFinite);
  const gdd = rows.map((x) => x.gddBase10).filter(Number.isFinite);
  const maxTempDays = rows.filter((x) => Number.isFinite(x.temperatureMaxC)).length;
  const minTempDays = rows.filter((x) => Number.isFinite(x.temperatureMinC)).length;
  const hot = rows.filter((x) => x.hotDay35 === true).length;
  const frost = rows.filter((x) => x.frostDay0 === true).length;
  const rainCoveragePct = rows.length ? rain.length / rows.length * 100 : 0;
  const et0CoveragePct = rows.length ? et0.length / rows.length * 100 : 0;
  const gddCoveragePct = rows.length ? gdd.length / rows.length * 100 : 0;
  const maxTempCoveragePct = rows.length ? maxTempDays / rows.length * 100 : 0;
  const minTempCoveragePct = rows.length ? minTempDays / rows.length * 100 : 0;
  const precipitationMm = rainCoveragePct >= 80 ? rain.reduce((a, b) => a + b, 0) : null;
  const referenceEt0Mm = et0CoveragePct >= 80 ? et0.reduce((a, b) => a + b, 0) : null;
  return {
    days: rows.length,
    rainCoveragePct: Number(rainCoveragePct.toFixed(1)),
    et0CoveragePct: Number(et0CoveragePct.toFixed(1)),
    gddCoveragePct: Number(gddCoveragePct.toFixed(1)),
    precipitationMm: precipitationMm === null ? null : Number(precipitationMm.toFixed(1)),
    referenceEt0Mm: referenceEt0Mm === null ? null : Number(referenceEt0Mm.toFixed(1)),
    atmosphericWaterRatio: referenceEt0Mm !== null && referenceEt0Mm > 0 && precipitationMm !== null ? Number((precipitationMm / referenceEt0Mm).toFixed(3)) : null,
    referenceDemandGapMm: referenceEt0Mm !== null && precipitationMm !== null ? Number(Math.max(0, referenceEt0Mm - precipitationMm).toFixed(1)) : null,
    growingDegreeDaysBase10: gddCoveragePct >= 80 ? Math.round(gdd.reduce((a, b) => a + b, 0)) : null,
    daysAtOrAbove35C: maxTempCoveragePct >= 80 ? hot : null,
    daysAtOrBelow0C: minTempCoveragePct >= 80 ? frost : null
  };
}
function monthlyClimatology(rows) {
  const annualMonth = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const key = row.year + "-" + row.month;
    const item = annualMonth.get(key) || { year: row.year, month: row.month, days: 0, rain: [], et0: [], tmean: [] };
    item.days += 1;
    if (Number.isFinite(row.precipitationMm)) item.rain.push(row.precipitationMm);
    if (Number.isFinite(row.et0Mm)) item.et0.push(row.et0Mm);
    if (Number.isFinite(row.temperatureMeanC)) item.tmean.push(row.temperatureMeanC);
    annualMonth.set(key, item);
  }
  const byMonth = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, rain: [], et0: [], tmean: [], years: 0 }));
  for (const item of annualMonth.values()) {
    const target = byMonth[item.month - 1];
    const expectedDays = new Date(Date.UTC(item.year, item.month, 0)).getUTCDate();
    const minimumCoverage = Math.ceil(expectedDays * 0.8);
    const rainComplete = item.days >= minimumCoverage && item.rain.length >= minimumCoverage;
    const et0Complete = item.days >= minimumCoverage && item.et0.length >= minimumCoverage;
    if (rainComplete) target.rain.push(item.rain.reduce((a, b) => a + b, 0));
    if (et0Complete) target.et0.push(item.et0.reduce((a, b) => a + b, 0));
    if (item.tmean.length >= minimumCoverage) target.tmean.push(average(item.tmean));
    if (rainComplete && et0Complete) target.years += 1;
  }
  return byMonth.map((item) => ({
    month: item.month,
    meanRainMm: item.rain.length ? Number(average(item.rain).toFixed(1)) : null,
    meanEt0Mm: item.et0.length ? Number(average(item.et0).toFixed(1)) : null,
    meanTemperatureC: item.tmean.length ? Number(average(item.tmean).toFixed(1)) : null,
    years: item.years
  }));
}
function threeMonthWaterBalanceAnomaly(rows) {
  const monthly = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const key = row.year + "-" + String(row.month).padStart(2, "0");
    const item = monthly.get(key) || { year: row.year, month: row.month, precipitation: [], et0: [], days: 0 };
    if (Number.isFinite(row.precipitationMm)) item.precipitation.push(row.precipitationMm);
    if (Number.isFinite(row.et0Mm)) item.et0.push(row.et0Mm);
    item.days += 1;
    monthly.set(key, item);
  }
  const values = [...monthly.values()].sort((a, b) => a.year - b.year || a.month - b.month).map((item) => ({
    year: item.year,
    month: item.month,
    balance: (() => {
      const expectedDays = new Date(Date.UTC(item.year, item.month, 0)).getUTCDate();
      const minimumCoverage = Math.ceil(expectedDays * 0.8);
      return item.days >= minimumCoverage && item.precipitation.length >= minimumCoverage && item.et0.length >= minimumCoverage ? item.precipitation.reduce((x, y) => x + y, 0) - item.et0.reduce((x, y) => x + y, 0) : null;
    })()
  }));
  const windows = [];
  for (let i = 2; i < values.length; i++) {
    const a = values[i - 2], b = values[i - 1], c = values[i];
    const consecutive = b.year * 12 + b.month - (a.year * 12 + a.month) === 1 && c.year * 12 + c.month - (b.year * 12 + b.month) === 1;
    if (consecutive && [a.balance, b.balance, c.balance].every(Number.isFinite)) {
      windows.push({ year: c.year, endMonth: c.month, waterBalanceMm: a.balance + b.balance + c.balance });
    }
  }
  const latest = windows.at(-1);
  if (!latest) return { status: "insufficient_data", zScore: null, sampleYears: 0, latestWindow: null };
  const sameSeason = windows.filter((x) => x.endMonth === latest.endMonth);
  if (sameSeason.length < 8) return {
    status: "insufficient_data",
    zScore: null,
    sampleYears: sameSeason.length,
    latestWindow: { year: latest.year, endMonth: latest.endMonth, waterBalanceMm: Number(latest.waterBalanceMm.toFixed(1)) }
  };
  const mean = average(sameSeason.map((x) => x.waterBalanceMm));
  const variance = average(sameSeason.map((x) => Math.pow(x.waterBalanceMm - mean, 2)));
  const standardDeviation = Math.sqrt(variance || 0);
  if (standardDeviation < 1e-6) return {
    status: "low_variability",
    zScore: 0,
    sampleYears: sameSeason.length,
    latestWindow: { year: latest.year, endMonth: latest.endMonth, waterBalanceMm: Number(latest.waterBalanceMm.toFixed(1)) },
    baselineMeanMm: Number(mean.toFixed(1)),
    baselineStandardDeviationMm: 0
  };
  const z = (latest.waterBalanceMm - mean) / standardDeviation;
  const attention = z <= -2 ? "high" : z <= -1.5 ? "elevated" : z <= -1 ? "watch" : "normal";
  return {
    status: "exploratory",
    zScore: Number(z.toFixed(2)),
    attention,
    sampleYears: sameSeason.length,
    latestWindow: { year: latest.year, endMonth: latest.endMonth, waterBalanceMm: Number(latest.waterBalanceMm.toFixed(1)) },
    baselineMeanMm: Number(mean.toFixed(1)),
    baselineStandardDeviationMm: Number(standardDeviation.toFixed(1)),
    method: "same_calendar_end_month_three_month_rainfall_minus_reference_et0_zscore",
    disclaimer: "Not SPEI, scPDSI or the official Mexican Drought Monitor. Regional screening only."
  };
}
function seasonalClimateFeatures(rows, year, cropCycle) {
  const cycle = String(cropCycle || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const winter = /autumn|winter|otono|invierno|\boi\b/.test(cycle);
  const from = winter ? 11 : 5, to = winter ? 4 : 10;
  const selected = rows.filter((row) => {
    if (winter) return row.year === year - 1 && row.month >= 11 || row.year === year && row.month <= 4;
    return row.year === year && row.month >= from && row.month <= to;
  });
  if (selected.length < 145) return { precipitationMm: null, referenceEt0Mm: null, gddBase10: null, hotDays35: null };
  const summary = summarizeWindow(selected);
  if (summary.rainCoveragePct < 80 || summary.et0CoveragePct < 80 || summary.gddCoveragePct < 80) {
    return { precipitationMm: null, referenceEt0Mm: null, gddBase10: null, hotDays35: null };
  }
  return {
    precipitationMm: summary.precipitationMm,
    referenceEt0Mm: summary.referenceEt0Mm,
    gddBase10: summary.growingDegreeDaysBase10,
    hotDays35: summary.daysAtOrAbove35C
  };
}
function normalizeYieldKgHa(value, unit) {
  const v = Number(value), u = String(unit || "").trim().toLowerCase().replaceAll(" ", "").replaceAll("\xE1", "a");
  if (!Number.isFinite(v) || v <= 0) return null;
  if (["kg/ha", "kgha-1", "kgha^-1", "kghectarea"].includes(u)) return v;
  if (["t/ha", "ton/ha", "ton/ha-1", "tha-1", "t/ha-1", "toneladas/ha", "toneladas/hectarea"].includes(u)) return v * 1e3;
  return null;
}
function solveLinearSystem(matrix, vector) {
  const n = vector.length;
  const a = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    if (Math.abs(a[pivot][col]) < 1e-10) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const divisor = a[col][col];
    for (let j = col; j <= n; j++) a[col][j] /= divisor;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let j = col; j <= n; j++) a[row][j] -= factor * a[col][j];
    }
  }
  return a.map((row) => row[n]);
}
function fitRidge(rows, lambda = 10) {
  const featureCount = 4;
  const means = Array.from({ length: featureCount }, (_, i) => average(rows.map((r) => r.features[i])));
  const scales = Array.from({ length: featureCount }, (_, i) => {
    const variance = average(rows.map((r) => Math.pow(r.features[i] - means[i], 2)));
    return Math.sqrt(variance || 0) || 1;
  });
  const matrix = Array.from({ length: featureCount + 1 }, () => Array(featureCount + 1).fill(0));
  const vector = Array(featureCount + 1).fill(0);
  for (const row of rows) {
    const x = [1, ...row.features.map((v, i) => (v - means[i]) / scales[i])];
    for (let i = 0; i < x.length; i++) {
      vector[i] += x[i] * row.yieldKgHa;
      for (let j = 0; j < x.length; j++) matrix[i][j] += x[i] * x[j];
    }
  }
  for (let i = 1; i < matrix.length; i++) matrix[i][i] += lambda;
  const coefficients = solveLinearSystem(matrix, vector);
  return coefficients ? { means, scales, coefficients } : null;
}
function predictRidge(model, features) {
  const x = [1, ...features.map((value, i) => (value - model.means[i]) / model.scales[i])];
  return x.reduce((sum, value, i) => sum + value * model.coefficients[i], 0);
}
function validateRegionalYieldModel(rawRows, climateRows) {
  const sourceRows = rawRows || [];
  const normalizeLabel = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
  const normalizeCycle2 = (value) => {
    const label = normalizeLabel(value);
    if (["pv", "spring_summer", "primavera-verano", "primavera verano", "primavera-verano (pv)", "primavera verano (pv)"].includes(label) || /\bpv\b/.test(label)) return "spring_summer";
    if (["oi", "autumn_winter", "otono-invierno", "otono invierno", "otono-invierno (oi)", "otono invierno (oi)"].includes(label) || /\boi\b/.test(label)) return "autumn_winter";
    if (["perennial", "perenne"].includes(label)) return "perennial";
    return label;
  };
  const normalizeWater = (value) => {
    const label = normalizeLabel(value);
    if (["rainfed", "temporal"].includes(label)) return "rainfed";
    if (["irrigated", "riego", "irrigado"].includes(label)) return "irrigated";
    return label;
  };
  const cropCycles = [...new Set(sourceRows.map((row) => normalizeCycle2(row.crop_cycle ?? row.cropCycle ?? "unspecified")))].sort();
  const waterModalities = [...new Set(sourceRows.map((row) => normalizeWater(row.water_modality ?? row.waterModality ?? "unspecified")))].sort();
  const commodityCodes = [...new Set(sourceRows.map((row) => normalizeLabel(row.commodity_code ?? row.commodityCode ?? "unspecified")))].sort();
  const varieties = [...new Set(sourceRows.map((row) => normalizeLabel(row.variety_or_species ?? row.varietyOrSpecies ?? "unspecified")))].sort();
  if (cropCycles.length !== 1 || cropCycles[0] === "unspecified" || waterModalities.length !== 1 || waterModalities[0] === "unspecified" || commodityCodes.length !== 1 || varieties.length !== 1) {
    return {
      status: "insufficient_data",
      method: "ridge_regression_climate_yield_v1",
      trainingRows: 0,
      distinctYears: 0,
      prediction: null,
      availableCohorts: { cropCycles, waterModalities, commodityCodes, varieties },
      reason: "Las observaciones oficiales mezclan o no identifican ciclo, modalidad h\xEDdrica, c\xF3digo de cultivo o variedad. Selecciona una cohorte agron\xF3micamente comparable; no se agregan variedades o productos distintos."
    };
  }
  if (!["spring_summer", "autumn_winter"].includes(cropCycles[0])) {
    return {
      status: "insufficient_data",
      method: "ridge_regression_climate_yield_v1",
      trainingRows: 0,
      distinctYears: 0,
      prediction: null,
      availableCohorts: { cropCycles, waterModalities },
      reason: "Este modelo s\xF3lo tiene ventanas fenol\xF3gicas definidas para ciclos primavera\u2013verano y oto\xF1o\u2013invierno. Cultivos perennes/protegidos requieren un calendario y modelo espec\xEDfico; no se extrapola mayo\u2013octubre."
    };
  }
  const cohort = { cropCycle: cropCycles[0], waterModality: waterModalities[0], commodityCode: commodityCodes[0], variety: varieties[0] };
  const annualGroups = /* @__PURE__ */ new Map();
  let validSourceRows = 0;
  for (const row of sourceRows) {
    const year = Number(row.reference_year ?? row.referenceYear);
    const yieldKgHa = normalizeYieldKgHa(row.yield_value ?? row.yieldValue, row.yield_unit ?? row.yieldUnit);
    if (!Number.isInteger(year) || yieldKgHa === null) continue;
    validSourceRows += 1;
    const group = annualGroups.get(year) || [];
    group.push({
      yieldKgHa,
      sourceCode: row.source_code ?? row.sourceCode ?? "unknown",
      datasetVersion: row.dataset_version ?? row.datasetVersion ?? null,
      sourceFileSha256: row.source_file_sha256 ?? row.sourceFileSha256 ?? null,
      sourceUrl: row.source_url ?? row.sourceUrl ?? null,
      commodityCode: row.commodity_code ?? row.commodityCode ?? null,
      variety: row.variety_or_species ?? row.varietyOrSpecies ?? null
    });
    annualGroups.set(year, group);
  }
  const annualObservations = [];
  const conflictingYears = [];
  for (const [year, observations] of [...annualGroups.entries()].sort((a, b) => a[0] - b[0])) {
    const values = observations.map((x) => x.yieldKgHa);
    const minimum = Math.min(...values), maximum = Math.max(...values);
    const tolerance = Math.max(1, Math.abs((minimum + maximum) / 2) * 5e-3);
    if (maximum - minimum > tolerance) {
      conflictingYears.push({
        year,
        yieldsKgHa: observations.map((x) => Number(x.yieldKgHa.toFixed(1))),
        sources: [...new Set(observations.map((x) => x.sourceCode))]
      });
      continue;
    }
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const consolidated = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    annualObservations.push({
      year,
      yieldKgHa: consolidated,
      sourceCodes: [...new Set(observations.map((x) => x.sourceCode))],
      sourceFileHashes: [...new Set(observations.map((x) => x.sourceFileSha256).filter(Boolean))]
    });
  }
  if (conflictingYears.length) {
    return {
      status: "insufficient_data",
      method: "ridge_regression_climate_yield_v1",
      sourceRows: sourceRows.length,
      validSourceRows,
      distinctYears: annualGroups.size,
      prediction: null,
      conflictingYears,
      cohort,
      reason: "Hay valores de rendimiento discordantes para el mismo a\xF1o en las fuentes oficiales seleccionadas. El modelo se bloquea hasta reconciliar SIAP/SIACON y variedades; no promedia discrepancias entre fuentes."
    };
  }
  const usable = [];
  for (const annual of annualObservations) {
    const sourceRowsForYear = annualGroups.get(annual.year) || [];
    const seasonalCycle = sourceRowsForYear[0]?.crop_cycle ?? sourceRowsForYear[0]?.cropCycle;
    const features = seasonalClimateFeatures(climateRows, annual.year, seasonalCycle);
    if (![features.precipitationMm, features.referenceEt0Mm, features.gddBase10, features.hotDays35].every(Number.isFinite)) continue;
    usable.push({
      year: annual.year,
      yieldKgHa: annual.yieldKgHa,
      sourceCodes: annual.sourceCodes,
      sourceFileHashes: annual.sourceFileHashes,
      features: [features.precipitationMm, features.referenceEt0Mm, features.gddBase10, features.hotDays35]
    });
  }
  usable.sort((a, b) => a.year - b.year);
  const years = [...new Set(usable.map((x) => x.year))];
  if (usable.length < 20 || years.length < 12) {
    return {
      status: "insufficient_data",
      method: "ridge_regression_climate_yield_v1",
      sourceRows: sourceRows.length,
      validSourceRows,
      trainingRows: usable.length,
      deduplicatedRows: Math.max(0, validSourceRows - annualObservations.length),
      distinctYears: years.length,
      prediction: null,
      reason: "Se requieren al menos 20 observaciones anuales municipales v\xE1lidas despu\xE9s de deduplicar fuentes y 12 a\xF1os distintos con unidades de rendimiento verificadas."
    };
  }
  const validationStartYear = years[Math.max(1, Math.floor(years.length * 0.8))];
  const training = usable.filter((row) => row.year < validationStartYear);
  const holdout = usable.filter((row) => row.year >= validationStartYear);
  if (holdout.length < 3) return { status: "insufficient_data", method: "ridge_regression_climate_yield_v1", trainingRows: usable.length, distinctYears: years.length, prediction: null, reason: "No hay suficientes a\xF1os independientes para validar fuera de muestra." };
  const model = fitRidge(training);
  if (!model) return { status: "not_promoted", method: "ridge_regression_climate_yield_v1", trainingRows: usable.length, distinctYears: years.length, prediction: null, reason: "La matriz de entrenamiento no pudo resolverse." };
  const errors = holdout.map((row) => row.yieldKgHa - predictRidge(model, row.features));
  const mae = average(errors.map(Math.abs));
  const rmse = Math.sqrt(average(errors.map((e) => e * e)));
  const baseline = quantile(training.map((x) => x.yieldKgHa), 0.5);
  const baselineMae = average(holdout.map((row) => Math.abs(row.yieldKgHa - baseline)));
  const observedMean = average(holdout.map((x) => x.yieldKgHa));
  const ssTot = holdout.reduce((sum, row) => sum + Math.pow(row.yieldKgHa - observedMean, 2), 0);
  const ssRes = errors.reduce((sum, e) => sum + e * e, 0);
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : null;
  const meanBiasPct = observedMean > 0 ? Math.abs(average(errors)) / observedMean * 100 : null;
  const promoted = mae < baselineMae * 0.9 && r2 !== null && r2 > 0 && meanBiasPct !== null && meanBiasPct <= 20;
  if (!promoted) return {
    status: "not_promoted",
    method: "ridge_regression_climate_yield_v1",
    sourceRows: sourceRows.length,
    validSourceRows,
    trainingRows: training.length,
    validationRows: holdout.length,
    deduplicatedRows: Math.max(0, validSourceRows - annualObservations.length),
    distinctYears: years.length,
    validationStartYear,
    cohort,
    metrics: {
      maeKgHa: Number(mae.toFixed(1)),
      rmseKgHa: Number(rmse.toFixed(1)),
      baselineMaeKgHa: Number(baselineMae.toFixed(1)),
      r2: Number(r2?.toFixed(3) ?? "NaN"),
      meanBiasPct: Number(meanBiasPct?.toFixed(2) ?? "NaN")
    },
    prediction: null,
    reason: "El modelo no super\xF3 el baseline de mediana hist\xF3rica con el margen de seguridad requerido; no se publica una predicci\xF3n de rendimiento."
  };
  const finalModel = fitRidge(usable);
  const lastFiveYears = years.slice(-5);
  const recentSeasonRows = usable.filter((row) => lastFiveYears.includes(row.year));
  const nextFeatures = [0, 1, 2, 3].map((index) => average(recentSeasonRows.map((row) => row.features[index])));
  const prediction = Math.max(0, predictRidge(finalModel, nextFeatures));
  const residualP80 = quantile(errors.map(Math.abs), 0.8) || mae;
  return {
    status: "validated_experimental",
    method: "ridge_regression_climate_yield_v1",
    sourceRows: sourceRows.length,
    validSourceRows,
    trainingRows: usable.length,
    validationRows: holdout.length,
    deduplicatedRows: Math.max(0, validSourceRows - annualObservations.length),
    distinctYears: years.length,
    validationStartYear,
    cohort,
    metrics: {
      maeKgHa: Number(mae.toFixed(1)),
      rmseKgHa: Number(rmse.toFixed(1)),
      baselineMaeKgHa: Number(baselineMae.toFixed(1)),
      r2: Number(r2.toFixed(3)),
      meanBiasPct: Number(meanBiasPct.toFixed(2))
    },
    prediction: {
      expectedYieldKgHa: Number(prediction.toFixed(1)),
      lowerYieldKgHa: Number(Math.max(0, prediction - residualP80).toFixed(1)),
      upperYieldKgHa: Number((prediction + residualP80).toFixed(1)),
      scenarioBasis: "mean_climate_features_of_last_five_complete_years",
      horizon: "municipal_climatology_scenario_not_a_weather_forecast",
      intervalMethod: "holdout_absolute_error_p80_not_a_formal_probability_interval"
    },
    reason: "La regresi\xF3n super\xF3 el baseline en validaci\xF3n cronol\xF3gica por a\xF1os completos. La salida es un escenario municipal bajo clima hist\xF3rico reciente, no un pron\xF3stico meteorol\xF3gico de la pr\xF3xima temporada ni una predicci\xF3n parcelaria."
  };
}
function buildRegionalClimateProfile({ records, location, now = /* @__PURE__ */ new Date() }) {
  if (!Array.isArray(records) || records.length < 365) throw new Error("At least one year of daily climate records is required.");
  const derived = deriveRegionalClimateRows2(records, location);
  const validRain = derived.filter((x) => Number.isFinite(x.precipitationMm));
  const validTemp = derived.filter((x) => Number.isFinite(x.temperatureMeanC));
  const validEt0 = derived.filter((x) => Number.isFinite(x.et0Mm));
  const latestDate = derived.at(-1)?.date;
  const coverage = {
    totalDays: derived.length,
    precipitationDays: validRain.length,
    temperatureDays: validTemp.length,
    et0Days: validEt0.length,
    precipitationPct: Number((validRain.length / derived.length * 100).toFixed(1)),
    et0Pct: Number((validEt0.length / derived.length * 100).toFixed(1))
  };
  const years = [...new Set(derived.map((x) => x.year))].sort();
  const monthly = monthlyClimatology(derived);
  const maxDate = toUtcDate(latestDate);
  const recent = (days) => derived.filter((x) => {
    const date = toUtcDate(x.date);
    return date <= maxDate && date >= new Date(maxDate.getTime() - (days - 1) * DAY_MS);
  });
  const recent30 = summarizeWindow(recent(30));
  const recent90 = summarizeWindow(recent(90));
  const recent365 = summarizeWindow(recent(365));
  const growingMonths = monthly.filter((x) => x.month >= 5 && x.month <= 10);
  const wettestMonth = [...growingMonths].filter((x) => x.meanRainMm !== null).sort((a, b) => b.meanRainMm - a.meanRainMm)[0] || null;
  const waterBalanceAnomaly = threeMonthWaterBalanceAnomaly(derived);
  const rainySeasonRain = growingMonths.reduce((sum, x) => sum + (x.meanRainMm || 0), 0);
  const rainySeasonEt0 = growingMonths.reduce((sum, x) => sum + (x.meanEt0Mm || 0), 0);
  const dryMonthCount = growingMonths.filter((x) => x.meanRainMm !== null && x.meanEt0Mm !== null && x.meanRainMm < x.meanEt0Mm).length;
  const yearly = years.map((year) => {
    const rows = derived.filter((x) => x.year === year && x.month >= 5 && x.month <= 10);
    return { year, ...summarizeWindow(rows) };
  }).filter((item) => item.days >= 145 && item.rainCoveragePct >= 80 && item.et0CoveragePct >= 80 && item.gddCoveragePct >= 80);
  const completeSeasonYears = yearly.length;
  const annualRain = yearly.map((x) => x.precipitationMm);
  const annualGdd = yearly.map((x) => x.growingDegreeDaysBase10);
  const annualRainMedian = quantile(annualRain, 0.5);
  const annualRainP20 = quantile(annualRain, 0.2);
  const annualRainP80 = quantile(annualRain, 0.8);
  const avgGdd = average(annualGdd);
  const lowRecentRain = recent90.atmosphericWaterRatio !== null && recent90.atmosphericWaterRatio < 0.65;
  const coverageSufficient = completeSeasonYears >= 8 && coverage.precipitationPct >= 80 && coverage.et0Pct >= 80;
  const recommendations = [
    {
      id: "rainfall_window",
      title: "Ajustar el inicio de siembra al comportamiento del temporal",
      priority: "high",
      type: "season_planning",
      status: coverageSufficient ? "evidence_available" : "limited_evidence",
      observation: wettestMonth ? "En la climatolog\xEDa de mayo\u2013octubre, el mes con mayor precipitaci\xF3n media es " + wettestMonth.month + " ( " + wettestMonth.meanRainMm + " mm/mes )." : "No hay cobertura suficiente para identificar el periodo lluvioso.",
      action: "Usar la ventana lluviosa hist\xF3rica como referencia y confirmar el establecimiento efectivo de humedad en el suelo antes de sembrar. No convertir una fecha promedio en una orden autom\xE1tica de siembra.",
      rationale: "La climatolog\xEDa local y los escenarios de aptitud del programa clim\xE1tico estatal justifican revisar la ventana productiva por municipio, pero la fecha efectiva depende de humedad disponible en el suelo, variedad y manejo.",
      evidence: ["NASA_POWER_30Y_DAILY", "QUERETARO_PEACCEQ_2021_2050"],
      confidence: coverageSufficient ? "regional_climatology" : "insufficient"
    },
    {
      id: "water_balance",
      title: "Vigilar el balance de lluvia frente a demanda atmosf\xE9rica",
      priority: lowRecentRain ? "critical" : "high",
      type: "water_management",
      status: recent90.atmosphericWaterRatio === null ? "limited_evidence" : "evidence_available",
      observation: "En los \xFAltimos 90 d\xEDas de datos disponibles, la lluvia fue " + recent90.precipitationMm + " mm frente a ET0 de referencia de " + recent90.referenceEt0Mm + " mm; relaci\xF3n lluvia/ET0 = " + (recent90.atmosphericWaterRatio ?? "no disponible") + ".",
      action: "Cuando la relaci\xF3n sea baja, revisar humedad real en la zona radicular, disponibilidad de riego y etapa fenol\xF3gica con asistencia t\xE9cnica. No calcular litros de riego s\xF3lo con lluvia menos ET0: faltan escurrimiento, infiltraci\xF3n, capacidad de campo, profundidad radicular y Kc del cultivo.",
      rationale: "FAO-56 define ETc = Kc \xD7 ET0 y exige el coeficiente del cultivo y su etapa para traducir demanda atmosf\xE9rica a requerimientos del cultivo.",
      evidence: ["NASA_POWER_30Y_DAILY", "FAO56_CROP_EVAPOTRANSPIRATION"],
      confidence: recent90.atmosphericWaterRatio === null ? "insufficient" : "regional_screening"
    },
    {
      id: "crop_scenarios",
      title: "Comparar escenarios de ma\xEDz y frijol antes de concentrar la siembra",
      priority: "high",
      type: "crop_diversification",
      status: "scenario_required",
      observation: "El Programa Estatal de Acci\xF3n ante el Cambio Clim\xE1tico de Quer\xE9taro incluye escenarios de aptitud potencial para ma\xEDz y frijol bajo distintos escenarios clim\xE1ticos; la UAQ document\xF3 cambios espaciales en la sequ\xEDa agr\xEDcola entre regiones del estado.",
      action: "Comparar ambos cultivos por parcela usando suelo, agua disponible, ciclo/variedad, costos y demanda confirmada. Tratar la diversificaci\xF3n como escenario a evaluar, no como sustituci\xF3n autom\xE1tica del cultivo tradicional.",
      rationale: "La aptitud regional puede cambiar entre municipios y escenarios; un promedio estatal no define la idoneidad de una parcela.",
      evidence: ["QUERETARO_PEACCEQ_2021_2050", "UAQ_SC_PDSI_QUERETARO_2024"],
      confidence: "regional_evidence_field_validation_required"
    },
    {
      id: "thermal_calendar",
      title: "Ajustar variedad y ciclo a la ventana t\xE9rmica local",
      priority: "medium",
      type: "phenology",
      status: coverageSufficient ? "evidence_available" : "limited_evidence",
      observation: "La suma media de grados-d\xEDa base 10 \xB0C durante mayo\u2013octubre es " + (Number.isFinite(avgGdd) ? Math.round(avgGdd) : "no disponible") + ". En ese periodo se observan " + dryMonthCount + " meses en los que la precipitaci\xF3n media queda por debajo de ET0.",
      action: "Registrar variedad, fecha real de siembra y madurez esperada; contrastar los grados-d\xEDa acumulados y el riesgo de calor/helada con el calendario de la variedad. El umbral base 10 \xB0C es una caracter\xEDstica del modelo de cribado y debe validarse por cultivo/variedad.",
      rationale: "Los estudios mexicanos de predicci\xF3n de ma\xEDz en el centro del pa\xEDs combinan \xEDndices vegetales y grados-calor para anticipar rendimiento.",
      evidence: ["UNAM_CENTRO_MEXICO_MAIZE_2012", "NASA_POWER_30Y_DAILY"],
      confidence: coverageSufficient ? "regional_climatology" : "insufficient"
    },
    {
      id: "regional_water_anomaly",
      title: "Vigilar anomal\xEDas locales del balance h\xEDdrico",
      priority: waterBalanceAnomaly.attention === "high" ? "high" : waterBalanceAnomaly.attention === "elevated" ? "high" : "medium",
      type: "drought_screening",
      status: waterBalanceAnomaly.status === "exploratory" ? "evidence_available" : "limited_evidence",
      observation: waterBalanceAnomaly.zScore === null ? "No hay ocho ventanas anuales comparables para calcular una anomal\xEDa h\xEDdrica robusta." : "La anomal\xEDa estandarizada de tres meses para el cierre " + waterBalanceAnomaly.latestWindow?.endMonth + " es " + waterBalanceAnomaly.zScore + " desviaciones est\xE1ndar respecto a la climatolog\xEDa local.",
      action: "Contrastar esta se\xF1al con el Monitor de Sequ\xEDa SMN/CONAGUA y observaciones de humedad en la zona radicular. Activar revisi\xF3n t\xE9cnica cuando dos fuentes independientes coincidan; no suspender riego ni cambiar cultivos s\xF3lo por este valor.",
      rationale: "La investigaci\xF3n de la UAQ muestra que los patrones de sequ\xEDa agr\xEDcola difieren entre las regiones fisiogr\xE1ficas de Quer\xE9taro; el an\xE1lisis debe ser local y no estatal agregado.",
      evidence: ["UAQ_SC_PDSI_QUERETARO_2024", "SMN_MONITOR_SEQUIA"],
      confidence: waterBalanceAnomaly.status === "exploratory" ? "regional_screening_not_official_drought_class" : "insufficient"
    },
    {
      id: "yield_satellite_calibration",
      title: "Construir rendimiento predictivo con cosecha medida y sat\xE9lite",
      priority: "high",
      type: "yield_model_data",
      status: "data_collection_required",
      observation: "La predicci\xF3n parcelaria requiere cosecha real conciliada con superficie, variedad, sistema productivo y temporada. Sentinel-2 permite generar series de NDVI/EVI para observar el desarrollo del cultivo; la imagen sola no sustituye la validaci\xF3n de campo.",
      action: "En cada cosecha registrar superficie, kg cosechados, humedad/est\xE1ndar de calidad y p\xE9rdidas; asociar esa temporada con clima y serie NDVI/EVI. Mantener la predicci\xF3n bloqueada hasta contar con historial suficiente y validaci\xF3n temporal.",
      rationale: "Un estudio de ma\xEDz en el centro de M\xE9xico us\xF3 NDVI, grados-d\xEDa y LAI; un estudio de Sentinel-2 en Acambay encontr\xF3 utilidad del NDVI pero tambi\xE9n riesgo de sobreestimaci\xF3n en ciertos rangos.",
      evidence: ["UNAM_CENTRO_MEXICO_MAIZE_2012", "INIFAP_SENTINEL2_ACAMBAY_2025"],
      confidence: "method_evidence_local_calibration_required"
    }
  ];
  const dataQuality = [];
  if (years.length < 8) dataQuality.push("Menos de ocho a\xF1os con registros: ampliar historial antes de emitir conclusiones estables.");
  if (coverage.precipitationPct < 80) dataQuality.push("Cobertura de precipitaci\xF3n inferior al 80%.");
  if (coverage.et0Pct < 80) dataQuality.push("No fue posible calcular ET0 FAO-56 para al menos el 80% de los d\xEDas.");
  dataQuality.push("Coordenadas municipales corresponden a la cabecera municipal, no al centroide del pol\xEDgono ni a la parcela.");
  dataQuality.push("NASA POWER combina variables de distinta resoluci\xF3n espacial; usar este resultado como cribado regional, nunca como medici\xF3n parcelaria.");
  return {
    modelVersion: "qro-climate-screen-v1",
    modelFamily: "agroclimatic_screening_fao56",
    status: coverageSufficient ? "exploratory_regional" : "limited_data",
    generatedAt: now.toISOString(),
    location: { ...location, coordinateType: location.coordinateType || "producer_site" },
    period: { startDate: derived[0]?.date || null, endDate: latestDate, years: years.length },
    coverage,
    monthlyClimatology: monthly,
    rainySeason: {
      months: "May\u2013October",
      meanRainMm: Number(rainySeasonRain.toFixed(1)),
      meanEt0Mm: Number(rainySeasonEt0.toFixed(1)),
      monthsRainBelowEt0: dryMonthCount,
      wettestMonth: wettestMonth?.month ?? null
    },
    recent30,
    recent90,
    recent365,
    waterBalanceAnomaly,
    yieldClimateContext: {
      rainySeasonRainfallP20Mm: annualRainP20 === null ? null : Number(annualRainP20.toFixed(1)),
      rainySeasonRainfallMedianMm: annualRainMedian === null ? null : Number(annualRainMedian.toFixed(1)),
      rainySeasonRainfallP80Mm: annualRainP80 === null ? null : Number(annualRainP80.toFixed(1)),
      meanGrowingDegreeDaysBase10: avgGdd === null ? null : Math.round(avgGdd),
      annualSeries: yearly
    },
    recommendations,
    dataQuality,
    limitations: [
      "Esta salida es una evaluaci\xF3n agroclim\xE1tica regional basada en observaciones hist\xF3ricas/rean\xE1lisis; no es un pron\xF3stico meteorol\xF3gico de los pr\xF3ximos d\xEDas.",
      "ET0 es demanda atmosf\xE9rica de referencia. No equivale a ETc ni a litros de riego por hect\xE1rea.",
      "No se recomienda una variedad ni una fecha exacta sin suelo, sistema h\xEDdrico, fecha de establecimiento, fenolog\xEDa y validaci\xF3n de campo.",
      "Los rangos no son probabilidades calibradas de p\xE9rdida ni intervalos formales de predicci\xF3n de rendimiento.",
      "Los umbrales de 35 \xB0C y 0 \xB0C se cuentan como indicadores generales de exposici\xF3n t\xE9rmica; no son umbrales de da\xF1o validados para una variedad o cultivo espec\xEDfico.",
      "ET0 usa humedad relativa media diaria NASA POWER como aproximaci\xF3n FAO-56 cuando no se dispone de humedad m\xE1xima/m\xEDnima; validar con estaciones locales antes de usos de riego."
    ],
    sourceRefs: [
      { code: "NASA_POWER_30Y_DAILY", publisher: "NASA POWER", url: "https://power.larc.nasa.gov/docs/services/api/temporal/daily/", use: "Meteorolog\xEDa diaria, radiaci\xF3n, humedad y viento." },
      { code: "FAO56_CROP_EVAPOTRANSPIRATION", publisher: "FAO", url: "https://www.fao.org/4/x0490e/x0490e0a.htm", use: "Definici\xF3n de ET0, Kc y ETc." },
      { code: "SMN_MONITOR_SEQUIA", publisher: "SMN / CONAGUA", url: "https://smn.conagua.gob.mx/es/climatologia/monitor-de-sequia/monitor-de-sequia-en-mexico", use: "Fuente oficial para contrastar sequ\xEDa; NODALTRA no reproduce la clasificaci\xF3n oficial." },
      { code: "QUERETARO_PEACCEQ_2021_2050", publisher: "Gobierno del Estado de Quer\xE9taro / SEDESU", url: "https://queretaro.gob.mx/web/sedesu/cambio-climatico", use: "Escenarios de aptitud potencial para ma\xEDz y frijol." },
      { code: "UAQ_SC_PDSI_QUERETARO_2024", publisher: "Universidad Aut\xF3noma de Quer\xE9taro", url: "https://ri-ng.uaq.mx/handle/123456789/11168", use: "Cambios espaciales de sequ\xEDa agr\xEDcola 1961\u20132021." },
      { code: "UNAM_CENTRO_MEXICO_MAIZE_2012", publisher: "UNAM / Investigaciones Geogr\xE1ficas", url: "https://doi.org/10.14350/rig.30111", use: "NDVI, grados-d\xEDa y LAI para estimaci\xF3n de rendimiento de ma\xEDz en el centro de M\xE9xico." },
      { code: "INIFAP_SENTINEL2_ACAMBAY_2025", publisher: "Revista Mexicana de Ciencias Agr\xEDcolas / INIFAP", url: "https://doi.org/10.29312/remexca.v16i3.3636", use: "Validaci\xF3n local/regional de NDVI Sentinel-2 contra rendimiento de ma\xEDz." }
    ]
  };
}

// src/agri/predictive/nasa-power.mjs
var BASE_URL = "https://power.larc.nasa.gov/api/temporal/daily/point";
var PARAMETERS = [
  "PRECTOTCORR",
  "T2M_MAX",
  "T2M_MIN",
  "T2M",
  "RH2M",
  "WS2M",
  "ALLSKY_SFC_SW_DWN"
];
var validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value));
var compactDate = (value) => String(value).replaceAll("-", "");
var finiteOrNull = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > -900 ? number : null;
};
function parseNasaPowerDaily(payload) {
  const parameters = payload?.properties?.parameter;
  if (!parameters || typeof parameters !== "object") {
    throw new Error("NASA POWER response is missing properties.parameter.");
  }
  const dateKeys = [...new Set(Object.values(parameters).flatMap(
    (values) => values && typeof values === "object" ? Object.keys(values) : []
  ))].sort();
  if (!dateKeys.length) throw new Error("NASA POWER response contains no daily observations.");
  return dateKeys.map((key) => {
    if (!/^\d{8}$/.test(key)) throw new Error("NASA POWER returned an invalid date key.");
    const get = (name) => finiteOrNull(parameters[name]?.[key]);
    const solarRadiationKwhM2Day = get("ALLSKY_SFC_SW_DWN");
    return {
      date: key.slice(0, 4) + "-" + key.slice(4, 6) + "-" + key.slice(6, 8),
      precipitationMm: get("PRECTOTCORR"),
      temperatureMeanC: get("T2M"),
      temperatureMaxC: get("T2M_MAX"),
      temperatureMinC: get("T2M_MIN"),
      relativeHumidityPct: get("RH2M"),
      windSpeed2mMs: get("WS2M"),
      solarRadiationKwhM2Day,
      solarRadiationMjm2: solarRadiationKwhM2Day === null ? null : solarRadiationKwhM2Day * 3.6
    };
  });
}
async function fetchNasaPowerDaily({
  latitude,
  longitude,
  elevationM,
  startDate,
  endDate,
  fetchImpl = fetch,
  timeoutMs = 25e3
}) {
  const lat = Number(latitude), lon = Number(longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new Error("latitude is invalid.");
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new Error("longitude is invalid.");
  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) {
    throw new Error("startDate and endDate must be valid ISO dates.");
  }
  const rangeDays = (Date.parse(endDate + "T00:00:00Z") - Date.parse(startDate + "T00:00:00Z")) / 864e5;
  if (rangeDays > 366 * 12) throw new Error("NASA POWER request is limited to 12 years per call.");
  const url = new URL(BASE_URL);
  url.searchParams.set("parameters", PARAMETERS.join(","));
  url.searchParams.set("community", "AG");
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set("latitude", String(lat));
  if (Number.isFinite(Number(elevationM))) url.searchParams.set("site-elevation", String(Number(elevationM)));
  url.searchParams.set("start", compactDate(startDate));
  url.searchParams.set("end", compactDate(endDate));
  url.searchParams.set("format", "JSON");
  url.searchParams.set("time-standard", "UTC");
  const response = await fetchImpl(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    throw new Error("NASA POWER request failed with HTTP " + response.status + ".");
  }
  const payload = await response.json();
  const records = parseNasaPowerDaily(payload);
  const parameterMetadata = payload?.header?.parameters || {};
  return {
    provider: "NASA_POWER",
    sourceUrl: url.toString(),
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
    latitude: lat,
    longitude: lon,
    elevationM: Number.isFinite(Number(elevationM)) ? Number(elevationM) : null,
    startDate,
    endDate,
    recordCount: records.length,
    parameterMetadata,
    records
  };
}

// src/agri/predictive/repository.mjs
var CACHE_DAYS = 30;
var cacheExpiresAt = () => new Date(Date.now() + CACHE_DAYS * 864e5);
var isoDate2 = (date) => date.toISOString().slice(0, 10);
function getClimateWindow({ now = /* @__PURE__ */ new Date(), years = 30 } = {}) {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  const start = new Date(end);
  start.setUTCFullYear(start.getUTCFullYear() - years);
  return { startDate: isoDate2(start), endDate: isoDate2(end) };
}
function splitDateRange(startDate, endDate, maxYears = 10) {
  const parseExact = (value) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return null;
    const parsed = /* @__PURE__ */ new Date(value + "T00:00:00Z");
    return !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? null : parsed;
  };
  const start = parseExact(startDate), end = parseExact(endDate);
  if (!start || !end || startDate > endDate || !Number.isInteger(maxYears) || maxYears < 1 || maxYears > 12) {
    throw new Error("Invalid ISO date range.");
  }
  const chunks = [];
  let cursor = start;
  while (cursor <= end) {
    const next = new Date(cursor);
    next.setUTCFullYear(next.getUTCFullYear() + maxYears);
    const chunkEnd = next <= end ? next : end;
    chunks.push({ startDate: cursor.toISOString().slice(0, 10), endDate: chunkEnd.toISOString().slice(0, 10) });
    cursor = new Date(chunkEnd.getTime() + 864e5);
  }
  return chunks;
}
function makeLocationKey(location) {
  const fixed = (n) => Number(Number(n).toFixed(4));
  return [fixed(location.latitude), fixed(location.longitude), fixed(location.elevationM || 0)].join(":");
}
async function getNasaPowerHistory(client, { tenantId, location, startDate, endDate, fetchImpl = fetch }) {
  const locationKey = makeLocationKey(location);
  const cached = await client.query(
    "SELECT payload,fetched_at,expires_at,record_count FROM predictive_climate_cache WHERE tenant_id=$1 AND location_key=$2 AND source_code='NASA_POWER_DAILY' AND start_date=$3 AND end_date=$4 LIMIT 1",
    [tenantId, locationKey, startDate, endDate]
  );
  const cachedRow = cached.rows[0] || null;
  if (cachedRow && new Date(cachedRow.expires_at) > /* @__PURE__ */ new Date()) {
    return { ...cachedRow.payload, cache: { hit: true, fetchedAt: cachedRow.fetched_at, expiresAt: cachedRow.expires_at } };
  }
  try {
    const chunks = splitDateRange(startDate, endDate, 10);
    const results = [];
    for (const chunk of chunks) {
      results.push(await fetchNasaPowerDaily({
        latitude: location.latitude,
        longitude: location.longitude,
        elevationM: location.elevationM,
        startDate: chunk.startDate,
        endDate: chunk.endDate,
        fetchImpl
      }));
    }
    const records = results.flatMap((result) => result.records).sort((a, b) => a.date.localeCompare(b.date));
    const payload = {
      provider: "NASA_POWER",
      sourceUrl: results[0]?.sourceUrl || null,
      sourceUrls: results.map((result) => result.sourceUrl),
      fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
      latitude: location.latitude,
      longitude: location.longitude,
      elevationM: location.elevationM,
      startDate,
      endDate,
      recordCount: records.length,
      parameterMetadata: results.map((result) => result.parameterMetadata),
      records
    };
    const { rows } = await client.query(
      "INSERT INTO predictive_climate_cache(tenant_id,location_key,source_code,start_date,end_date,payload,record_count,fetched_at,expires_at) VALUES($1,$2,'NASA_POWER_DAILY',$3,$4,$5::jsonb,$6,$7,$8) ON CONFLICT(tenant_id,location_key,source_code,start_date,end_date) DO UPDATE SET payload=EXCLUDED.payload,record_count=EXCLUDED.record_count,fetched_at=EXCLUDED.fetched_at,expires_at=EXCLUDED.expires_at RETURNING fetched_at,expires_at,record_count",
      [tenantId, locationKey, startDate, endDate, JSON.stringify(payload), records.length, payload.fetchedAt, cacheExpiresAt()]
    );
    return { ...payload, cache: { hit: false, fetchedAt: rows[0].fetched_at, expiresAt: rows[0].expires_at } };
  } catch (error) {
    if (cachedRow) {
      return { ...cachedRow.payload, cache: {
        hit: true,
        stale: true,
        fetchedAt: cachedRow.fetched_at,
        expiresAt: cachedRow.expires_at,
        refreshError: error.message
      } };
    }
    throw error;
  }
}
function normalizeCropLabel(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}
function officialCropAliases(value) {
  const crop = normalizeCropLabel(value);
  if (["maiz", "maiz grano", "maiz de grano"].includes(crop)) return ["maiz", "maiz grano", "maiz de grano"];
  if (["frijol", "frijol grano", "frijol en grano"].includes(crop)) return ["frijol", "frijol grano", "frijol en grano"];
  return [crop];
}
function normalizeDataLabel(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}
function officialCycleAliases(value) {
  if (!value) return null;
  const cycle = normalizeDataLabel(value);
  if (["pv", "spring_summer", "primavera-verano", "primavera verano", "primavera verano (pv)", "primavera-verano (pv)"].includes(cycle)) return ["pv", "spring_summer", "primavera-verano", "primavera verano", "primavera verano (pv)", "primavera-verano (pv)"];
  if (["oi", "autumn_winter", "oto\xF1o-invierno", "otono-invierno", "otono invierno", "otono invierno (oi)", "oto\xF1o-invierno (oi)"].includes(cycle)) return ["oi", "autumn_winter", "oto\xF1o-invierno", "otono-invierno", "otono invierno", "otono invierno (oi)", "oto\xF1o-invierno (oi)"];
  if (["perennial", "perenne"].includes(cycle)) return ["perennial", "perenne"];
  return [cycle];
}
function officialWaterAliases(value) {
  if (!value) return null;
  const mode = normalizeDataLabel(value);
  if (["rainfed", "temporal"].includes(mode)) return ["rainfed", "temporal"];
  if (["irrigated", "riego", "irrigado"].includes(mode)) return ["irrigated", "riego", "irrigado"];
  return [mode];
}
async function getOfficialMunicipalYields(client, { tenantId, municipality, crop, cropCycle = null, waterModality = null, commodityCode = null, variety = null }) {
  const { rows } = await client.query(
    "SELECT reference_year,yield_value,yield_unit,crop_cycle,water_modality,source_code,dataset_version,source_url,source_file_sha256,commodity_code,commodity_name,variety_or_species,harvested_area_ha FROM official_production_statistics WHERE (tenant_id IS NULL OR tenant_id=$1) AND source_code IN ('SIAP_AGRICULTURA','SIACON') AND production_kind='crop' AND geography_level='municipality' AND lower(translate(state_name,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))='queretaro' AND lower(translate(municipality_name,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))=lower(translate($2,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun')) AND lower(translate(commodity_name,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))=ANY($3::text[]) AND ($4::text[] IS NULL OR lower(translate(crop_cycle,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))=ANY($4::text[])) AND ($5::text[] IS NULL OR lower(translate(water_modality,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))=ANY($5::text[])) AND ($6::text IS NULL OR commodity_code=$6) AND ($7::text[] IS NULL OR lower(translate(COALESCE(variety_or_species,''),'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))=ANY($7::text[])) AND yield_value IS NOT NULL AND yield_unit IS NOT NULL ORDER BY reference_year ASC,crop_cycle,water_modality",
    [tenantId, municipality, officialCropAliases(crop), officialCycleAliases(cropCycle), officialWaterAliases(waterModality), commodityCode, variety ? [normalizeDataLabel(variety)] : null]
  );
  return rows;
}
async function listOfficialCropCohorts(client, { tenantId, municipality }) {
  const { rows } = await client.query(
    "SELECT commodity_name AS crop,commodity_code AS commodity_code,variety_or_species AS variety,crop_cycle,water_modality,MAX(reference_year)::integer AS latest_year,COUNT(DISTINCT reference_year)::integer AS annual_observations,COUNT(DISTINCT source_file_sha256)::integer AS source_file_count FROM official_production_statistics WHERE (tenant_id IS NULL OR tenant_id=$1) AND source_code IN ('SIAP_AGRICULTURA','SIACON') AND geography_level='municipality' AND production_kind='crop' AND commodity_code IS NOT NULL AND NULLIF(trim(variety_or_species),'') IS NOT NULL AND crop_cycle IS NOT NULL AND water_modality IS NOT NULL AND lower(translate(state_name,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))='queretaro' AND lower(translate(municipality_name,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))=lower(translate($2,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun')) AND yield_value IS NOT NULL AND yield_unit IS NOT NULL AND lower(replace(yield_unit,' ','')) IN ('kg/ha','kgha-1','kgha^-1','kghectarea','t/ha','ton/ha','ton/ha-1','tha-1','t/ha-1','toneladas/ha','toneladas/hectarea') GROUP BY commodity_name,commodity_code,variety_or_species,crop_cycle,water_modality ORDER BY commodity_name,commodity_code,variety_or_species,crop_cycle,water_modality",
    [tenantId, municipality]
  );
  return rows;
}
async function getPublishedDemandSignals(client, { municipality = null, crop = null, limit: limit2 = 30 } = {}) {
  const safeLimit = Math.max(1, Math.min(100, Number.parseInt(limit2, 10) || 30));
  const cropAliases = crop ? officialCropAliases(crop) : null;
  const { rows } = await client.query(
    "SELECT commodity,production_kind,unit,destination_municipality, SUM(quantity)::numeric(16,3) AS requested_quantity,COUNT(*)::integer AS requirement_count, COUNT(DISTINCT tenant_id)::integer AS buyer_workspace_count, MIN(target_price_mxn)::numeric(14,2) AS target_price_min_mxn, MAX(target_price_mxn)::numeric(14,2) AS target_price_max_mxn, MIN(needed_from) AS first_needed_from,MAX(needed_until) AS last_needed_until FROM public_marketplace_demands WHERE publication_status='published' AND lower(translate(destination_state,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))='queretaro' AND (needed_until IS NULL OR needed_until>=current_date) AND ($1::text IS NULL OR lower(translate(destination_municipality,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))=lower(translate($1,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))) AND ($2::text[] IS NULL OR lower(translate(commodity,'\xE1\xE9\xED\xF3\xFA\xFC\xF1','aeiouun'))=ANY($2::text[])) GROUP BY commodity,production_kind,unit,destination_municipality ORDER BY SUM(quantity) DESC,COUNT(*) DESC LIMIT $3",
    [municipality, cropAliases, safeLimit]
  );
  return rows;
}
async function savePredictiveRun(client, { tenantId, identity, model, municipality, geographyType = "municipality", siteId = null, seasonId = null, crop = null }) {
  const sourceRefs = model.sourceRefs || [];
  const { rows } = await client.query(
    "INSERT INTO predictive_model_runs(tenant_id,model_family,model_version,geography_type,municipality,site_id,season_id,crop,status,output,source_refs,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12) RETURNING id,created_at",
    [
      tenantId,
      model.modelFamily,
      model.modelVersion,
      geographyType,
      municipality,
      siteId,
      seasonId,
      crop,
      model.status,
      JSON.stringify(model),
      JSON.stringify(sourceRefs),
      identity.userId
    ]
  );
  await client.query(
    "INSERT INTO audit_log(tenant_id,actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,'generated','predictive_model_run',$3,$4::jsonb)",
    [tenantId, identity.userId, rows[0].id, JSON.stringify({
      modelFamily: model.modelFamily,
      modelVersion: model.modelVersion,
      status: model.status,
      geographyType,
      municipality,
      crop,
      sourceCount: sourceRefs.length
    })]
  );
  return rows[0];
}
async function listPredictiveRuns(client, { municipality = null, limit: limit2 = 20 } = {}) {
  const safeLimit = Math.max(1, Math.min(100, Number.parseInt(limit2, 10) || 20));
  const { rows } = await client.query(
    "SELECT id,model_family,model_version,geography_type,municipality,crop,status,output,source_refs,created_at FROM predictive_model_runs WHERE ($1::text IS NULL OR lower(municipality)=lower($1)) ORDER BY created_at DESC LIMIT $2",
    [municipality, safeLimit]
  );
  return rows;
}

// src/agri/predictive/metno-forecast.mjs
var BASE_URL2 = "https://api.met.no/weatherapi/locationforecast/2.0/compact";
var TIME_ZONE = "America/Mexico_City";
var PERIODS = [["next_1_hours", 1], ["next_6_hours", 6], ["next_12_hours", 12]];
var finite = (value) => value !== null && value !== void 0 && Number.isFinite(Number(value));
var isoDay = (ms) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(ms));
  const values = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return values.year + "-" + values.month + "-" + values.day;
};
function localParts(ms) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(ms));
  return Object.fromEntries(parts.map((x) => [x.type, x.value]));
}
function nextLocalMidnightUtc(ms) {
  const current = localParts(ms);
  const nextDate = new Date(Date.UTC(Number(current.year), Number(current.month) - 1, Number(current.day) + 1));
  const desired = Date.UTC(nextDate.getUTCFullYear(), nextDate.getUTCMonth(), nextDate.getUTCDate(), 0, 0, 0);
  let candidate = desired;
  for (let i = 0; i < 3; i++) {
    const actual = localParts(candidate);
    const actualAsUtc = Date.UTC(
      Number(actual.year),
      Number(actual.month) - 1,
      Number(actual.day),
      Number(actual.hour),
      Number(actual.minute),
      Number(actual.second)
    );
    candidate += desired - actualAsUtc;
  }
  return candidate;
}
function intervalFor(entry, fields) {
  for (const [name, hours] of PERIODS) {
    const details = entry?.data?.[name]?.details;
    if (details && fields.some((field) => finite(details[field]))) {
      return { name, hours, details };
    }
  }
  return null;
}
function ensureDay(map, day) {
  if (!map.has(day)) {
    map.set(day, {
      date: day,
      temperatures: [],
      periodMinTemperatures: [],
      periodMaxTemperatures: [],
      humidity: [],
      wind: [],
      gust: [],
      precipitationMm: 0,
      hasPrecipitationPeriod: false,
      precipitationProbabilityPct: null,
      cloudCoverPct: null,
      intervalCount: 0
    });
  }
  return map.get(day);
}
function addPeriodRange(map, startMs, hours, minTemperatureC, maxTemperatureC) {
  const endMs = startMs + hours * 36e5;
  let cursor = startMs;
  while (cursor < endMs) {
    const day = isoDay(cursor);
    const boundary = Math.min(endMs, nextLocalMidnightUtc(cursor));
    const item = ensureDay(map, day);
    if (finite(minTemperatureC)) item.periodMinTemperatures.push(Number(minTemperatureC));
    if (finite(maxTemperatureC)) item.periodMaxTemperatures.push(Number(maxTemperatureC));
    cursor = boundary;
  }
}
function addIntervalProbability(map, startMs, hours, probabilityPct) {
  if (!finite(probabilityPct)) return;
  const endMs = startMs + hours * 36e5;
  let cursor = startMs;
  while (cursor < endMs) {
    const day = isoDay(cursor);
    const boundary = Math.min(endMs, nextLocalMidnightUtc(cursor));
    const item = ensureDay(map, day);
    item.precipitationProbabilityPct = Math.max(item.precipitationProbabilityPct ?? 0, Number(probabilityPct));
    cursor = boundary;
  }
}
function addPeriodPrecipitation(map, startMs, hours, amountMm, probabilityPct) {
  if (!finite(amountMm)) return;
  const endMs = startMs + hours * 36e5;
  const totalDuration = endMs - startMs;
  let cursor = startMs;
  while (cursor < endMs) {
    const day = isoDay(cursor);
    const boundary = Math.min(endMs, nextLocalMidnightUtc(cursor));
    const fraction = (boundary - cursor) / totalDuration;
    const item = ensureDay(map, day);
    item.precipitationMm += Number(amountMm) * fraction;
    item.hasPrecipitationPeriod = true;
    item.intervalCount += 1;
    if (finite(probabilityPct)) {
      item.precipitationProbabilityPct = Math.max(item.precipitationProbabilityPct ?? 0, Number(probabilityPct));
    }
    cursor = boundary;
  }
}
function parseMetNoForecast(payload, { now = /* @__PURE__ */ new Date() } = {}) {
  const series = payload?.properties?.timeseries;
  const updatedAt = payload?.properties?.meta?.updated_at || null;
  const units = payload?.properties?.meta?.units || {};
  if (!Array.isArray(series) || series.length < 5) throw new Error("MET Norway forecast has too few time steps.");
  const days = /* @__PURE__ */ new Map();
  for (const entry of series) {
    const timestamp = Date.parse(entry?.time || "");
    if (!Number.isFinite(timestamp)) continue;
    const day = isoDay(timestamp);
    const item = ensureDay(days, day);
    const instant = entry?.data?.instant?.details || {};
    for (const key of ["air_temperature", "relative_humidity", "wind_speed", "wind_speed_of_gust", "cloud_area_fraction"]) {
      if (!finite(instant[key])) continue;
      const v = Number(instant[key]);
      if (key === "air_temperature") item.temperatures.push(v);
      else if (key === "relative_humidity") item.humidity.push(v);
      else if (key === "wind_speed") item.wind.push(v);
      else if (key === "wind_speed_of_gust") item.gust.push(v);
      else if (key === "cloud_area_fraction") item.cloudCoverPct = v * 100;
    }
    const temperatureInterval = intervalFor(entry, ["air_temperature_min", "air_temperature_max"]);
    if (temperatureInterval) {
      addPeriodRange(
        days,
        timestamp,
        temperatureInterval.hours,
        temperatureInterval.details.air_temperature_min,
        temperatureInterval.details.air_temperature_max
      );
    }
    const precipitationInterval = intervalFor(entry, ["precipitation_amount"]);
    if (precipitationInterval) {
      addPeriodPrecipitation(
        days,
        timestamp,
        precipitationInterval.hours,
        precipitationInterval.details.precipitation_amount,
        null
      );
    }
    const probabilityInterval = intervalFor(entry, ["probability_of_precipitation"]);
    if (probabilityInterval) {
      addIntervalProbability(
        days,
        timestamp,
        probabilityInterval.hours,
        probabilityInterval.details.probability_of_precipitation
      );
    }
  }
  const today = isoDay(now.getTime());
  const dailyForecast = [...days.values()].filter((day) => day.date >= today).sort((a, b) => a.date.localeCompare(b.date)).map((item) => {
    const maxTemperatureC = item.periodMaxTemperatures.length ? Math.max(...item.periodMaxTemperatures, ...item.temperatures) : item.temperatures.length ? Math.max(...item.temperatures) : null;
    const minTemperatureC = item.periodMinTemperatures.length ? Math.min(...item.periodMinTemperatures, ...item.temperatures) : item.temperatures.length ? Math.min(...item.temperatures) : null;
    const averageTemperatureC = item.temperatures.length ? item.temperatures.reduce((a, b) => a + b, 0) / item.temperatures.length : null;
    const mean = (values) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    const precipitation = item.hasPrecipitationPeriod ? Number(item.precipitationMm.toFixed(1)) : null;
    const alerts2 = [];
    if (precipitation !== null && precipitation >= 20) alerts2.push({
      code: "HEAVY_RAIN_SCREEN",
      severity: "watch",
      message: "Precipitaci\xF3n prevista elevada a escala del punto meteorol\xF3gico; revisar drenaje, acceso, erosi\xF3n y programaci\xF3n de labores."
    });
    if (maxTemperatureC !== null && maxTemperatureC >= 35) alerts2.push({
      code: "HEAT_EXPOSURE_SCREEN",
      severity: "watch",
      message: "Temperatura m\xE1xima prevista alta; verificar etapa fenol\xF3gica, disponibilidad de agua y recomendaciones espec\xEDficas del cultivo."
    });
    if (minTemperatureC !== null && minTemperatureC <= 2) alerts2.push({
      code: "COLD_EXPOSURE_SCREEN",
      severity: "watch",
      message: "Temperatura m\xEDnima prevista baja; revisar sensibilidad de la variedad y etapa fenol\xF3gica."
    });
    return {
      date: item.date,
      minTemperatureC: minTemperatureC === null ? null : Number(minTemperatureC.toFixed(1)),
      maxTemperatureC: maxTemperatureC === null ? null : Number(maxTemperatureC.toFixed(1)),
      meanTemperatureC: averageTemperatureC === null ? null : Number(averageTemperatureC.toFixed(1)),
      precipitationMm: precipitation,
      precipitationProbabilityPct: item.precipitationProbabilityPct === null ? null : Number(item.precipitationProbabilityPct.toFixed(0)),
      meanRelativeHumidityPct: mean(item.humidity) === null ? null : Number(mean(item.humidity).toFixed(1)),
      cloudCoverPct: item.cloudCoverPct === null ? null : Number(item.cloudCoverPct.toFixed(1)),
      meanWindSpeedMs: mean(item.wind) === null ? null : Number(mean(item.wind).toFixed(1)),
      maximumWindGustMs: item.gust.length ? Number(Math.max(...item.gust).toFixed(1)) : null,
      alerts: alerts2,
      dataCoverage: { temperaturePoints: item.temperatures.length, precipitationIntervals: item.intervalCount }
    };
  });
  if (!dailyForecast.length) throw new Error("MET Norway forecast contains no future local days.");
  const alerts = dailyForecast.flatMap((day) => day.alerts.map((alert) => ({ ...alert, date: day.date })));
  return {
    status: "available",
    provider: "MET_NORWAY_LOCATIONFORECAST_2",
    modelUpdatedAt: updatedAt,
    fetchedAt: now.toISOString(),
    timeZone: TIME_ZONE,
    forecastStart: dailyForecast[0].date,
    forecastEnd: dailyForecast.at(-1).date,
    forecastDays: dailyForecast,
    alerts,
    units: {
      temperature: units.air_temperature || "celsius",
      precipitation: units.precipitation_amount || "mm",
      relativeHumidity: units.relative_humidity || "%",
      windSpeed: units.wind_speed || "m/s"
    },
    source: {
      name: "MET Norway Locationforecast 2.0",
      url: "https://api.met.no/weatherapi/locationforecast/2.0/documentation",
      license: "CC BY 4.0",
      attribution: "Weather forecast data from MET Norway, licensed under CC BY 4.0. NODALTRA derived daily summaries and screening flags from the source forecast."
    },
    limitations: [
      "Pron\xF3stico global de hasta nueve d\xEDas; la calidad y el detalle del modelo no son uniformes en todas las regiones.",
      "Las coordenadas representan una cabecera municipal o un punto de predio, no la variabilidad dentro de la parcela.",
      "Los indicadores de lluvia, calor y fr\xEDo son se\xF1ales de revisi\xF3n operativa, no alertas oficiales ni umbrales de da\xF1o de un cultivo espec\xEDfico.",
      "La precipitaci\xF3n de periodos de seis o doce horas que cruza medianoche se distribuye proporcionalmente entre d\xEDas como aproximaci\xF3n."
    ]
  };
}
async function fetchMetNoForecast({
  location,
  contactEmail,
  fetchImpl = fetch,
  timeoutMs = 18e3,
  now = /* @__PURE__ */ new Date()
}) {
  const email = String(contactEmail || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { status: "not_configured", reason: "METNO_CONTACT_EMAIL must contain a monitored company contact email before requests are enabled." };
  }
  const latitude = Number(Number(location.latitude).toFixed(4));
  const longitude = Number(Number(location.longitude).toFixed(4));
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error("MET Norway latitude/longitude are invalid.");
  }
  const url = new URL(BASE_URL2);
  url.searchParams.set("lat", String(latitude));
  url.searchParams.set("lon", String(longitude));
  if (location.elevationM !== null && location.elevationM !== void 0 && Number.isInteger(Number(location.elevationM)) && Number(location.elevationM) >= -500 && Number(location.elevationM) <= 9e3) {
    url.searchParams.set("altitude", String(Number(location.elevationM)));
  }
  const response = await fetchImpl(url, {
    headers: {
      accept: "application/json",
      "User-Agent": "NODALTRA-Agro-Intelligence/1.0 (+mailto:" + email + ")"
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (response.status === 204) return { status: "unavailable", reason: "MET Norway returned no forecast for this point." };
  if (!response.ok) throw new Error("MET Norway Locationforecast failed with HTTP " + response.status + ".");
  const payload = await response.json();
  const parsed = parseMetNoForecast(payload, { now });
  const expiresHeader = response.headers?.get?.("expires") || null;
  const providerExpiry = expiresHeader ? Date.parse(expiresHeader) : NaN;
  const providerExpiresAt = Number.isFinite(providerExpiry) ? new Date(providerExpiry).toISOString() : null;
  return { ...parsed, providerExpiresAt, location: { latitude, longitude, elevationM: location.elevationM ?? null } };
}

// src/agri/predictive/forecast-repository.mjs
var FORECAST_CACHE_MIN_HOURS = 4;
var expiry = (now, providerExpiresAt) => {
  const minimum = now.getTime() + FORECAST_CACHE_MIN_HOURS * 36e5;
  const providerExpiry = providerExpiresAt ? Date.parse(providerExpiresAt) : NaN;
  return new Date(Math.max(minimum, Number.isFinite(providerExpiry) ? providerExpiry : 0));
};
var forecastLocationKey = (location) => {
  const latitude = Number(Number(location.latitude).toFixed(4)).toFixed(4);
  const longitude = Number(Number(location.longitude).toFixed(4)).toFixed(4);
  const elevation = location.elevationM === null || location.elevationM === void 0 || location.elevationM === "" ? "surface-default" : String(Number(location.elevationM));
  return [latitude, longitude, elevation].join(":");
};
async function getMetNoForecastCached(client, {
  location,
  contactEmail,
  fetchImpl = fetch,
  now = /* @__PURE__ */ new Date()
}) {
  const locationKey = forecastLocationKey(location);
  const readCache = () => client.query(
    "SELECT payload,fetched_at,expires_at,model_updated_at FROM predictive_weather_forecast_cache WHERE location_key=$1 AND provider_code='MET_NORWAY_LOCATIONFORECAST_2' LIMIT 1",
    [locationKey]
  );
  let cached = await readCache();
  let row = cached.rows[0] || null;
  if (row && new Date(row.expires_at) > now) {
    return { ...row.payload, cache: { hit: true, fetchedAt: row.fetched_at, expiresAt: row.expires_at } };
  }
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
    ["nodaltra:metno:" + locationKey]
  );
  cached = await readCache();
  row = cached.rows[0] || null;
  if (row && new Date(row.expires_at) > now) {
    return { ...row.payload, cache: { hit: true, fetchedAt: row.fetched_at, expiresAt: row.expires_at } };
  }
  const email = String(contactEmail || "").trim();
  if (!email) {
    if (row) {
      return { ...row.payload, cache: {
        hit: true,
        stale: true,
        fetchedAt: row.fetched_at,
        expiresAt: row.expires_at,
        refreshError: "METNO_CONTACT_EMAIL is not configured; stale public forecast reused."
      } };
    }
    return {
      status: "not_configured",
      provider: "MET_NORWAY_LOCATIONFORECAST_2",
      reason: "Configura METNO_CONTACT_EMAIL con un correo corporativo monitoreado para habilitar el pron\xF3stico y cumplir los t\xE9rminos del proveedor."
    };
  }
  try {
    const result = await fetchMetNoForecast({ location, contactEmail: email, fetchImpl, now });
    if (result.status !== "available") {
      if (row) return { ...row.payload, cache: {
        hit: true,
        stale: true,
        fetchedAt: row.fetched_at,
        expiresAt: row.expires_at,
        refreshError: result.reason || "Provider forecast unavailable."
      } };
      return result;
    }
    const fetchedAt = now.toISOString();
    const { rows } = await client.query(
      "INSERT INTO predictive_weather_forecast_cache(tenant_id,location_key,provider_code,latitude,longitude,elevation_m,model_updated_at,fetched_at,expires_at,payload) VALUES(NULL,$1,'MET_NORWAY_LOCATIONFORECAST_2',$2,$3,$4,$5,$6,$7,$8::jsonb) ON CONFLICT(location_key,provider_code) DO UPDATE SET latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,elevation_m=EXCLUDED.elevation_m,model_updated_at=EXCLUDED.model_updated_at,fetched_at=EXCLUDED.fetched_at,expires_at=EXCLUDED.expires_at,payload=EXCLUDED.payload RETURNING fetched_at,expires_at,model_updated_at",
      [
        locationKey,
        result.location.latitude,
        result.location.longitude,
        result.location.elevationM,
        result.modelUpdatedAt,
        fetchedAt,
        expiry(now, result.providerExpiresAt),
        JSON.stringify(result)
      ]
    );
    return { ...result, cache: { hit: false, fetchedAt: rows[0].fetched_at, expiresAt: rows[0].expires_at } };
  } catch (error) {
    if (row) {
      return { ...row.payload, cache: {
        hit: true,
        stale: true,
        fetchedAt: row.fetched_at,
        expiresAt: row.expires_at,
        refreshError: error.message
      } };
    }
    return { status: "unavailable", provider: "MET_NORWAY_LOCATIONFORECAST_2", reason: error.message };
  }
}

// src/agri/predictive/http.mjs
var writeRoles3 = /* @__PURE__ */ new Set(["owner", "admin", "operator"]);
var uuid4 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var fail2 = (send3, res, status, message) => send3(res, status, { error: message });
var municipalities = JSON.parse(await readFile(new URL("../../../config/queretaro-municipalities.json", import.meta.url), "utf8"));
var normalizeMunicipality = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX").trim();
var municipalityByName = new Map(municipalities.map((item) => [normalizeMunicipality(item.municipality), item]));
var normalizeCycle = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
var canonicalCycle = (value) => {
  const cycle = normalizeCycle(value);
  if (["pv", "spring_summer", "primavera-verano", "primavera verano", "primavera verano (pv)"].includes(cycle)) return "spring_summer";
  if (["oi", "autumn_winter", "oto\xF1o-invierno", "otono-invierno", "otono invierno"].includes(cycle)) return "autumn_winter";
  return cycle;
};
var canonicalWater = (value) => {
  const mode = normalizeCycle(value);
  if (["rainfed", "temporal", "secano"].includes(mode)) return "rainfed";
  if (["irrigated", "riego", "irrigado"].includes(mode)) return "irrigated";
  return mode;
};
function allowed2(identity, send3, res) {
  if (!writeRoles3.has(identity.role)) {
    fail2(send3, res, 403, "Insufficient tenant role.");
    return false;
  }
  return true;
}
function dateWindow() {
  return getClimateWindow({ now: /* @__PURE__ */ new Date(), years: 30 });
}
async function localYieldBaseline(client, { tenantId, season }) {
  const historical = await client.query(
    "SELECT fs.id,fs.area_hectares,SUM(CASE WHEN h.unit='kg' THEN h.gross_quantity WHEN h.unit='ton' THEN h.gross_quantity*1000 ELSE NULL END) AS gross_kg FROM field_seasons fs JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id JOIN harvest_events h ON h.season_id=fs.id AND h.tenant_id=fs.tenant_id WHERE fs.tenant_id=$1 AND fs.status='closed' AND lower(fs.crop)=lower($2) AND fs.production_system=$3 AND lower(ps.municipality)=lower($4) AND fs.cycle IS NOT DISTINCT FROM $5 AND fs.irrigation_method IS NOT DISTINCT FROM $6 AND fs.soil_type IS NOT DISTINCT FROM $7 GROUP BY fs.id,fs.area_hectares HAVING COUNT(*) FILTER (WHERE h.unit NOT IN ('kg','ton'))=0",
    [tenantId, season.crop, season.production_system, season.municipality, season.cycle, season.irrigation_method, season.soil_type]
  );
  const yields = historical.rows.map((row) => Number(row.gross_kg) / Number(row.area_hectares)).filter((value) => Number.isFinite(value) && value > 0);
  return buildYieldBaseline({
    areaHectares: season.area_hectares,
    historicalYieldsKgHa: yields,
    currentCrop: season.crop,
    productionSystem: season.production_system,
    minimumCycles: 5
  });
}
async function handlePredictiveApi({ method, path, url, client, identity, readBody: readBody2, req, send: send3, res }) {
  if (method === "GET" && path === "/api/v1/predictive/municipalities") {
    return send3(res, 200, { municipalities, coordinateDisclaimer: "Referencias operativas de cabeceras municipales sembradas por NODALTRA; no son centroides oficiales de pol\xEDgonos ni coordenadas de parcelas. Los predios con GPS registrado usan su propio punto." });
  }
  if (method === "GET" && path === "/api/v1/predictive/crop-catalog") {
    const municipalityName = String(url.searchParams.get("municipality") || "").trim();
    const location = municipalityByName.get(normalizeMunicipality(municipalityName));
    if (!location) return fail2(send3, res, 400, "Selecciona uno de los 18 municipios v\xE1lidos de Quer\xE9taro."), true;
    const cohorts = await listOfficialCropCohorts(client, { tenantId: identity.tenantId, municipality: location.municipality });
    return send3(res, 200, { municipality: location.municipality, cohorts, caveat: "El cat\xE1logo solo incluye cohortes con datos oficiales importados y unidades de rendimiento compatibles; no indica disponibilidad actual ni recomienda sembrar." });
  }
  if (method === "GET" && path === "/api/v1/predictive/runs") {
    return send3(res, 200, { runs: await listPredictiveRuns(client, {
      municipality: url.searchParams.get("municipality") || null,
      limit: url.searchParams.get("limit") || 20
    }) });
  }
  if (method === "POST" && path === "/api/v1/predictive/assess") {
    if (!allowed2(identity, send3, res)) return true;
    const input = await readBody2(req);
    const municipalityName = String(input.municipality || "").trim();
    const location = municipalityByName.get(normalizeMunicipality(municipalityName));
    if (!location) return fail2(send3, res, 400, "Selecciona uno de los 18 municipios v\xE1lidos de Quer\xE9taro."), true;
    let season = null;
    if (input.fieldSeasonId) {
      if (!uuid4.test(input.fieldSeasonId)) return fail2(send3, res, 400, "Invalid field season ID."), true;
      const found = await client.query(
        "SELECT fs.*,ps.municipality,ps.state,ps.latitude,ps.longitude,ps.elevation_m,ps.name AS site_name FROM field_seasons fs JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id WHERE fs.id=$1 AND fs.tenant_id=$2 LIMIT 1",
        [input.fieldSeasonId, identity.tenantId]
      );
      if (!found.rows[0]) return fail2(send3, res, 404, "Field season not found in this tenant."), true;
      season = found.rows[0];
      if (normalizeMunicipality(season.municipality) !== normalizeMunicipality(location.municipality)) {
        return fail2(send3, res, 400, "Field season municipality does not match the requested municipality."), true;
      }
      if (input.cropCycle && season.cycle && canonicalCycle(input.cropCycle) !== canonicalCycle(season.cycle)) {
        return fail2(send3, res, 400, "Selected SIAP crop cycle does not match the selected field season."), true;
      }
      const seasonWaterModality = season.irrigation_method === "rainfed" ? "rainfed" : season.irrigation_method ? "irrigated" : null;
      if (input.waterModality && seasonWaterModality && canonicalWater(input.waterModality) !== canonicalWater(seasonWaterModality)) {
        return fail2(send3, res, 400, "Selected SIAP water modality does not match the selected field season."), true;
      }
    }
    if (season && input.crop) {
      const requestedLabels = new Set(officialCropAliases(input.crop));
      const seasonLabels = officialCropAliases(season.crop);
      if (!seasonLabels.some((value) => requestedLabels.has(value))) {
        return fail2(send3, res, 400, "Requested crop does not match the selected field season."), true;
      }
    }
    const crop = String(season?.crop || input.crop || "").trim().slice(0, 100) || null;
    const { startDate, endDate } = dateWindow();
    const siteCoordinates = Boolean(season && season.latitude !== null && season.latitude !== void 0 && season.longitude !== null && season.longitude !== void 0 && Number.isFinite(Number(season.latitude)) && Number.isFinite(Number(season.longitude)));
    const measuredSiteElevation = season && season.elevation_m !== null && season.elevation_m !== void 0 && Number.isFinite(Number(season.elevation_m)) ? Number(season.elevation_m) : null;
    const elevationSource = siteCoordinates ? measuredSiteElevation === null ? "municipal_headquarters_proxy" : "producer_site_reported" : "municipal_headquarters_reference";
    const climateLocation = siteCoordinates ? { ...location, latitude: Number(season.latitude), longitude: Number(season.longitude), elevationM: measuredSiteElevation ?? Number(location.elevationM), elevationSource, coordinateType: "production_site", siteName: season.site_name } : { ...location, coordinateType: "municipal_headquarters", elevationSource };
    const forecastLocation = siteCoordinates ? { ...location, latitude: Number(season.latitude), longitude: Number(season.longitude), elevationM: measuredSiteElevation, coordinateType: "production_site", siteName: season.site_name } : { ...location, coordinateType: "municipal_headquarters" };
    const [climate, shortRangeForecast] = await Promise.all([
      getNasaPowerHistory(client, { tenantId: identity.tenantId, location: climateLocation, startDate, endDate }),
      getMetNoForecastCached(client, { location: forecastLocation, contactEmail: process.env.METNO_CONTACT_EMAIL })
    ]);
    const model = buildRegionalClimateProfile({ records: climate.records, location: climateLocation });
    model.dataFreshness = {
      fetchedAt: climate.fetchedAt,
      cacheHit: climate.cache?.hit === true,
      staleCache: climate.cache?.stale === true,
      requestedEndDate: endDate,
      observedEndDate: climate.endDate,
      geography: climateLocation.coordinateType,
      elevationSource,
      shortRangeForecastCacheHit: shortRangeForecast.cache?.hit === true,
      shortRangeForecastStale: shortRangeForecast.cache?.stale === true
    };
    if (siteCoordinates && measuredSiteElevation === null) {
      model.dataQuality.push("El predio tiene coordenadas registradas, pero no altitud medida. ET0 usa la elevaci\xF3n de cabecera municipal como proxy; registra la altitud del predio para mejorar la correcci\xF3n de presi\xF3n.");
    }
    model.recommendations = model.recommendations.map((item) => ({
      ...item,
      evidenceRefs: item.evidence.map((code) => model.sourceRefs.find((source) => source.code === code) || { code, publisher: "Research / official source registry", url: null })
    }));
    let officialYieldModel = null;
    let localBaseline = null;
    let officialYieldRows = 0;
    if (crop) {
      const selectedCycle = input.cropCycle || season?.cycle || null;
      const selectedWaterModality = input.waterModality || (season?.irrigation_method === "rainfed" ? "rainfed" : season?.irrigation_method ? "irrigated" : null);
      const officialRows = await getOfficialMunicipalYields(client, {
        tenantId: identity.tenantId,
        municipality: location.municipality,
        crop,
        cropCycle: selectedCycle,
        waterModality: selectedWaterModality,
        commodityCode: input.commodityCode || null,
        variety: input.variety || null
      });
      officialYieldRows = officialRows.length;
      const officialSourceMap = /* @__PURE__ */ new Map();
      for (const row of officialRows.filter((item) => item.source_file_sha256)) {
        const key = row.source_code + ":" + row.source_file_sha256;
        const existing = officialSourceMap.get(key);
        const year = Number(row.reference_year);
        if (existing) {
          existing.firstReferenceYear = Math.min(existing.firstReferenceYear, year);
          existing.lastReferenceYear = Math.max(existing.lastReferenceYear, year);
        } else {
          officialSourceMap.set(key, {
            sourceCode: row.source_code,
            datasetVersion: row.dataset_version,
            sourceUrl: row.source_url,
            fileSha256: row.source_file_sha256,
            firstReferenceYear: year,
            lastReferenceYear: year
          });
        }
      }
      const officialSourceFiles = [...officialSourceMap.values()];
      for (const source of officialSourceFiles) {
        const existing = model.sourceRefs.find((item) => item.code === source.sourceCode && item.fileSha256 === source.fileSha256);
        if (!existing) model.sourceRefs.push({
          code: source.sourceCode,
          publisher: source.sourceCode === "SIACON" ? "SIAP / SIACON" : "SIAP",
          url: source.sourceUrl,
          datasetVersion: source.datasetVersion,
          fileSha256: source.fileSha256,
          use: "Archivo oficial importado para cohortes de rendimiento municipal."
        });
      }
      officialYieldModel = validateRegionalYieldModel(officialRows, deriveRegionalClimateRows(climate.records, location));
      model.yieldModel = {
        scope: "municipal_crop",
        crop,
        selectedCohort: { cropCycle: selectedCycle, waterModality: selectedWaterModality },
        officialRows: officialYieldRows,
        sourceFiles: officialSourceFiles,
        result: officialYieldModel,
        warning: "Modelo municipal experimental; no sustituye un pron\xF3stico de parcela. S\xF3lo se expone si supera validaci\xF3n cronol\xF3gica frente al baseline. Se bloquea ante rendimientos discordantes por a\xF1o."
      };
    }
    if (season) {
      localBaseline = await localYieldBaseline(client, { tenantId: identity.tenantId, season });
      model.fieldSeasonContext = {
        fieldSeasonId: season.id,
        crop: season.crop,
        productionSystem: season.production_system,
        areaHectares: Number(season.area_hectares),
        localHarvestBaseline: localBaseline,
        warning: "El hist\xF3rico de la empresa se mantiene separado de las estad\xEDsticas SIAP; no se mezclan ambos niveles de observaci\xF3n."
      };
    }
    const marketDemandSignals = await getPublishedDemandSignals(client, {
      municipality: location.municipality,
      crop,
      limit: 30
    });
    model.marketDemandSignals = {
      asOfDate: (/* @__PURE__ */ new Date()).toISOString(),
      scope: "published_active_b2b_demands_for_queretaro_municipality",
      count: marketDemandSignals.length,
      signals: marketDemandSignals,
      caveat: "Snapshot of published and unexpired marketplace requirements only. Not total market demand, historical trend or a forecast; price fields are buyer target-price ranges, not completed transaction prices."
    };
    const demandRequirementCount = marketDemandSignals.reduce((sum, row) => sum + Number(row.requirement_count || 0), 0);
    const demandWorkspaceCount = marketDemandSignals.reduce((sum, row) => sum + Number(row.buyer_workspace_count || 0), 0);
    const demandProducts = [...new Set(marketDemandSignals.map((row) => row.commodity))].slice(0, 5);
    model.recommendations.push({
      id: "published_buyer_demand",
      title: "Contrastar la siembra con requerimientos B2B vigentes",
      priority: marketDemandSignals.length ? "high" : "medium",
      type: "commercial_demand",
      status: marketDemandSignals.length ? "evidence_available" : "no_published_signal",
      observation: marketDemandSignals.length ? "Hay " + demandRequirementCount + " requerimientos publicados agrupados en " + marketDemandSignals.length + " combinaciones producto/unidad/destino, desde " + demandWorkspaceCount + " espacios compradores. Productos observados: " + demandProducts.join(", ") + "." : "No hay requerimientos B2B publicados y vigentes para este municipio en el marketplace consultado. La ausencia de publicaciones no demuestra ausencia de demanda.",
      action: "Antes de aumentar o cambiar superficie, validar con el comprador calidad, unidad, volumen, precio objetivo, destino y fecha; buscar compromisos repetibles y no sembrar s\xF3lo porque exista un requerimiento abierto.",
      rationale: "La oferta planeada debe contrastarse con necesidades verificables de compra. Esta se\xF1al procede de requerimientos vigentes de la red NODALTRA; no se extrapola a demanda estatal total.",
      evidence: ["NODALTRA_PUBLIC_B2B_DEMAND"],
      evidenceRefs: [{ code: "NODALTRA_PUBLIC_B2B_DEMAND", publisher: "NODALTRA B2B Marketplace", url: null }],
      confidence: marketDemandSignals.length ? "published_platform_snapshot" : "no_published_signal"
    });
    model.sourceRefs.push({
      code: "NODALTRA_PUBLIC_B2B_DEMAND",
      publisher: "NODALTRA B2B Marketplace",
      url: null,
      use: "Requerimientos compradores publicados y vigentes agregados por producto, unidad y municipio de destino; snapshot, no tendencia hist\xF3rica."
    });
    model.shortRangeForecast = shortRangeForecast;
    model.sourceRefs.push({ code: "MET_NORWAY_LOCATIONFORECAST_2", publisher: "MET Norway", url: "https://api.met.no/weatherapi/locationforecast/2.0/documentation", license: "CC BY 4.0", use: "Pron\xF3stico global de hasta nueve d\xEDas; agregados diarios derivados por NODALTRA." });
    const forecastAlerts = shortRangeForecast.status === "available" ? shortRangeForecast.alerts || [] : [];
    const forecastAlertDays = [...new Set(forecastAlerts.map((item) => item.date))];
    model.recommendations.push({
      id: "short_range_weather_forecast",
      title: "Programar labores con el pron\xF3stico meteorol\xF3gico de nueve d\xEDas",
      priority: forecastAlerts.length ? "high" : "medium",
      type: "short_range_weather",
      status: shortRangeForecast.status || "unavailable",
      observation: shortRangeForecast.status === "available" ? "Pron\xF3stico MET Norway actualizado " + (shortRangeForecast.modelUpdatedAt || "sin marca de actualizaci\xF3n") + ". Horizonte " + shortRangeForecast.forecastStart + " a " + shortRangeForecast.forecastEnd + ". D\xEDas con se\xF1ales generales de lluvia intensa, calor o fr\xEDo: " + (forecastAlertDays.join(", ") || "ninguno seg\xFAn el cribado") + "." : shortRangeForecast.reason || "El proveedor de pron\xF3stico de corto plazo no est\xE1 disponible.",
      action: "Consultar la previsi\xF3n antes de labores de campo, aplicaciones, cosecha y transporte. Confirmar condiciones con el productor y con SMN; no tratar estas se\xF1ales como alertas oficiales ni como umbrales de da\xF1o espec\xEDficos del cultivo.",
      rationale: "MET Norway publica un pron\xF3stico global de hasta nueve d\xEDas. NODALTRA agrega intervalos de precipitaci\xF3n de 1, 6 o 12 horas en d\xEDas locales de Quer\xE9taro.",
      evidence: ["MET_NORWAY_LOCATIONFORECAST_2"],
      evidenceRefs: [{ code: "MET_NORWAY_LOCATIONFORECAST_2", publisher: "MET Norway", url: "https://api.met.no/weatherapi/locationforecast/2.0/documentation" }],
      confidence: shortRangeForecast.status === "available" ? "provider_forecast_regional" : "not_available"
    });
    model.dataProvenance = {
      climateProvider: "NASA_POWER_DAILY",
      climateStartDate: climate.startDate,
      climateEndDate: climate.endDate,
      geography: climateLocation.coordinateType,
      elevationSource,
      shortRangeForecastProvider: shortRangeForecast.provider || null,
      shortRangeForecastLocationType: forecastLocation.coordinateType,
      cropYieldSource: crop ? "official_production_statistics_SIAP_or_SIACON" : null,
      localHarvestSource: season ? "tenant_harvest_events" : null
    };
    const saved = await savePredictiveRun(client, {
      tenantId: identity.tenantId,
      identity,
      model,
      municipality: location.municipality,
      geographyType: season ? "field_season" : "municipality",
      seasonId: season?.id || null,
      crop
    });
    return send3(res, 200, {
      runId: saved.id,
      createdAt: saved.created_at,
      climateCache: climate.cache,
      officialYieldRows,
      model
    });
  }
  return false;
}

// src/agri/http.mjs
var sourceRegistry = [
  { code: "SIAP_AGRICULTURE_CLOSE", label: "SIAP \u2014 Cierre agr\xEDcola anual", publisher: "Secretar\xEDa de Agricultura / SIAP", class: "official_statistical", url: "https://nube.agricultura.gob.mx/datosAbiertos/Agricola.php", cadence: "annual", caveat: "Historical production, area, yield, PMR and value. Not live farm inventory." },
  { code: "SIAP_LIVESTOCK_CLOSE", label: "SIAP \u2014 Cierre pecuario anual", publisher: "Secretar\xEDa de Agricultura / SIAP", class: "official_statistical", url: "https://nube.agricultura.gob.mx/cierre_pecuario/", cadence: "annual", caveat: "Annual output and price/weight statistics. Not an individual farm inventory." },
  { code: "SNIIM_WHOLESALE_REFERENCE", label: "SNIIM \u2014 Wholesale market references", publisher: "Secretar\xEDa de Econom\xEDa / SNIIM", class: "public_reference", url: "https://www.economia-sniim.gob.mx/analisis/Precios.asp", cadence: "daily_or_periodic", caveat: "Wholesale reference prices, not official producer prices or forecasts." },
  { code: "INEGI_INPC", label: "INEGI \u2014 INPC and components", publisher: "INEGI", class: "official_statistical", url: "https://www.inegi.org.mx/temas/inpc/", cadence: "monthly_and_biweekly", caveat: "Consumer-price context, not a farmgate quote." },
  { code: "NASA_POWER_DAILY", label: "NASA POWER \u2014 Daily agroclimate", publisher: "NASA / POWER", class: "open_scientific_data", url: "https://power.larc.nasa.gov/docs/services/api/temporal/daily/", cadence: "daily_with_processing_lag", caveat: "Regional gridded/reanalysis variables; not parcel-level sensor observations." },
  { code: "PRODUCER_QUOTE", label: "Producer commercial quote", publisher: "Producer / verified operator", class: "producer_quote", url: null, cadence: "per_quote", caveat: "Requires evidence, observation date, unit, quantity and validity window." },
  { code: "BUYER_QUOTE", label: "Buyer demand / target quote", publisher: "Buyer / verified operator", class: "buyer_quote", url: null, cadence: "per_quote", caveat: "Requires verified buyer, quantity, unit, destination and delivery window." }
];
var writeRoles4 = /* @__PURE__ */ new Set(["owner", "admin", "operator"]);
var adminRoles3 = /* @__PURE__ */ new Set(["owner", "admin"]);
var uuid5 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var invalid = (message) => ({ error: message });
function sendAuthError(send3, res) {
  return send3(res, 401, invalid("Valid tenant access token required."));
}
function requireRole(identity, roles, send3, res) {
  if (!roles.has(identity.role)) {
    send3(res, 403, invalid("Insufficient tenant role."));
    return false;
  }
  return true;
}
function setSessionCookie(res, token) {
  const parts = ["nodaltra_access=" + token, "HttpOnly", "SameSite=Strict", "Path=/api/v1", "Max-Age=43200"];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}
function clearSessionCookie(res) {
  const parts = ["nodaltra_access=", "HttpOnly", "SameSite=Strict", "Path=/api/v1", "Max-Age=0", "Expires=Thu, 01 Jan 1970 00:00:00 GMT"];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}
function requestOriginAllowed(req) {
  const origin = req.headers.origin;
  if (origin) {
    try {
      return new URL(origin).host === String(req.headers.host || "");
    } catch {
      return false;
    }
  }
  const hasCookie = String(req.headers.cookie || "").split(";").some((x) => x.trim().startsWith("nodaltra_access="));
  return !hasCookie;
}
function getSource(code) {
  return sourceRegistry.find((source) => source.code === code) || null;
}
function acceptedSourceUrl(source, url) {
  if (!url) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (source.code.startsWith("SIAP_")) return host === "nube.agricultura.gob.mx" || host === "www.gob.mx";
    if (source.code.startsWith("SNIIM_")) return host === "www.economia-sniim.gob.mx" || host === "economia-sniim.gob.mx";
    if (source.code.startsWith("INEGI_")) return host === "www.inegi.org.mx" || host === "inegi.org.mx";
    return /^https?:$/.test(new URL(url).protocol);
  } catch {
    return false;
  }
}
async function handleAgriApi({ req, res, url, readBody: readBody2, send: send3 }) {
  if (!url.pathname.startsWith("/api/v1/")) return false;
  const method = req.method || "GET";
  const path = url.pathname;
  if (method === "POST" && path === "/api/v1/auth/logout") {
    if (!requestOriginAllowed(req)) return send3(res, 403, invalid("Cross-origin logout rejected."));
    clearSessionCookie(res);
    return send3(res, 200, { loggedOut: true });
  }
  if (method === "GET" && path === "/api/v1/platform/setup") {
    const { rows } = await getPool().query("SELECT EXISTS(SELECT 1 FROM saas_tenants) AS has_tenants");
    return send3(res, 200, { initialBootstrapAvailable: !rows[0].has_tenants, tenantRegistrationEnabled: Boolean(process.env.SAAS_TENANT_REGISTRATION_SECRET) });
  }
  if (method === "POST" && path === "/api/v1/tenants/register") {
    if (!requestOriginAllowed(req)) return send3(res, 403, invalid("Cross-origin authentication request rejected."));
    const input = await readBody2(req);
    const secret = input.registrationSecret || req.headers["x-tenant-registration-secret"];
    if (!verifyBootstrapSecret(secret, process.env.SAAS_TENANT_REGISTRATION_SECRET)) return send3(res, 403, invalid("Tenant registration is disabled or credentials are invalid."));
    const created = await registerTenant(input, getPool(), verifyPassword);
    const accessToken = issueAccessToken(created, process.env.SAAS_JWT_SECRET);
    setSessionCookie(res, accessToken);
    return send3(res, 201, { authenticated: true, tokenType: "HttpOnlyCookie", expiresIn: 43200, user: created.user, tenant: created.tenant, role: created.role });
  }
  if (method === "GET" && path === "/api/v1/data-sources") {
    return send3(res, 200, { sources: sourceRegistry });
  }
  if (method === "POST" && path === "/api/v1/auth/bootstrap") {
    if (!requestOriginAllowed(req)) return send3(res, 403, invalid("Cross-origin authentication request rejected."));
    const input = await readBody2(req);
    const secret = input.bootstrapSecret || req.headers["x-bootstrap-secret"];
    if (!verifyBootstrapSecret(secret, process.env.SAAS_BOOTSTRAP_SECRET)) return send3(res, 403, invalid("Invalid bootstrap credentials."));
    const created = await bootstrapTenant(input, getPool());
    const accessToken = issueAccessToken(created, process.env.SAAS_JWT_SECRET);
    setSessionCookie(res, accessToken);
    return send3(res, 201, { authenticated: true, tokenType: "HttpOnlyCookie", expiresIn: 43200, user: created.user, tenant: created.tenant, role: created.role });
  }
  if (method === "POST" && path === "/api/v1/auth/login") {
    if (!requestOriginAllowed(req)) return send3(res, 403, invalid("Cross-origin authentication request rejected."));
    const input = await readBody2(req);
    const login = await loginUser(input, input.password, getPool(), verifyPassword);
    if (!login) return send3(res, 401, invalid("Email, password or tenant slug is invalid."));
    const accessToken = issueAccessToken(login, process.env.SAAS_JWT_SECRET);
    setSessionCookie(res, accessToken);
    return send3(res, 200, { authenticated: true, tokenType: "HttpOnlyCookie", expiresIn: 43200, user: login.user, tenant: login.tenant, role: login.role });
  }
  const identity = requestIdentity(req, process.env.SAAS_JWT_SECRET);
  if (!identity) return sendAuthError(send3, res);
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && !requestOriginAllowed(req)) {
    return send3(res, 403, invalid("Cross-origin mutation rejected."));
  }
  return withTenant(identity, async (client) => {
    const membership = await client.query(
      "SELECT m.role,t.status FROM saas_memberships m JOIN saas_tenants t ON t.id=m.tenant_id WHERE m.tenant_id=$1 AND m.user_id=$2",
      [identity.tenantId, identity.userId]
    );
    if (!membership.rows[0] || membership.rows[0].status !== "active") return sendAuthError(send3, res);
    identity.role = membership.rows[0].role;
    const marketplaceHandled = await handleMarketplaceApi({ method, path, url, client, identity, readBody: readBody2, req, send: send3, res });
    if (marketplaceHandled || res.writableEnded) return;
    const accountingHandled = await handleAccountingConnectorApi({ method, path, client, identity, readBody: readBody2, req, res });
    if (accountingHandled || res.writableEnded) return;
    const networkHandled = await handleNetworkApi({ method, path, url, client, identity, readBody: readBody2, send: send3, res, req });
    if (networkHandled || res.writableEnded) return;
    const predictiveHandled = await handlePredictiveApi({ method, path, url, client, identity, readBody: readBody2, send: send3, res, req });
    if (predictiveHandled || res.writableEnded) return;
    const operationsHandled = await handleAgriOperationsApi({ method, path, client, identity, readBody: readBody2, req, send: send3, res });
    if (operationsHandled || res.writableEnded) return;
    if (method === "GET" && path === "/api/v1/auth/me") {
      const { rows } = await client.query(
        "SELECT u.id,u.email,u.display_name,t.id AS tenant_id,t.slug,t.name AS tenant_name,m.role FROM saas_users u JOIN saas_memberships m ON m.user_id=u.id JOIN saas_tenants t ON t.id=m.tenant_id WHERE u.id=$1 AND t.id=$2",
        [identity.userId, identity.tenantId]
      );
      return send3(res, 200, { user: { id: rows[0].id, email: rows[0].email, displayName: rows[0].display_name }, tenant: { id: rows[0].tenant_id, slug: rows[0].slug, name: rows[0].tenant_name }, role: rows[0].role });
    }
    if (method === "POST" && path === "/api/v1/auth/members") {
      if (!requireRole(identity, adminRoles3, send3, res)) return;
      const input = await readBody2(req);
      const created = await createTenantMember(client, { ...input, tenantId: identity.tenantId });
      return send3(res, 201, created);
    }
    if (method === "GET" && path === "/api/v1/dashboard") {
      return send3(res, 200, { dashboard: await dashboard(client) });
    }
    if (method === "GET" && path === "/api/v1/sites") {
      const { rows } = await client.query(
        "SELECT s.*,p.display_name AS producer_name FROM production_sites s JOIN producers p ON p.id=s.producer_id AND p.tenant_id=s.tenant_id ORDER BY s.created_at DESC LIMIT 300"
      );
      return send3(res, 200, { sites: rows });
    }
    if (method === "GET" && path === "/api/v1/field-seasons") {
      const { rows } = await client.query(
        "SELECT fs.*,p.display_name AS producer_name,ps.name AS site_name FROM field_seasons fs JOIN producers p ON p.id=fs.producer_id AND p.tenant_id=fs.tenant_id JOIN production_sites ps ON ps.id=fs.site_id AND ps.tenant_id=fs.tenant_id ORDER BY fs.created_at DESC LIMIT 300"
      );
      return send3(res, 200, { seasons: rows });
    }
    if (method === "GET" && path === "/api/v1/buyer-requirements") {
      const { rows } = await client.query(
        "SELECT r.*,b.display_name AS buyer_name FROM buyer_requirements r JOIN buyers b ON b.id=r.buyer_id AND b.tenant_id=r.tenant_id ORDER BY r.created_at DESC LIMIT 300"
      );
      return send3(res, 200, { requirements: rows });
    }
    if (method === "GET" && path === "/api/v1/orders") {
      const { rows } = await client.query(
        "SELECT o.*,b.display_name AS buyer_name,l.commodity,l.unit,p.display_name AS producer_name FROM orders o JOIN buyers b ON b.id=o.buyer_id AND b.tenant_id=o.tenant_id JOIN offers f ON f.id=o.offer_id AND f.tenant_id=o.tenant_id JOIN production_lots l ON l.id=f.production_lot_id AND l.tenant_id=f.tenant_id JOIN producers p ON p.id=l.producer_id AND p.tenant_id=l.tenant_id ORDER BY o.created_at DESC LIMIT 300"
      );
      return send3(res, 200, { orders: rows });
    }
    if (method === "GET" && path === "/api/v1/animals") {
      const { rows } = await client.query(
        "SELECT a.*,p.display_name AS producer_name,l.commodity AS lot_commodity FROM livestock_animals a JOIN producers p ON p.id=a.producer_id AND p.tenant_id=a.tenant_id LEFT JOIN production_lots l ON l.id=a.production_lot_id AND l.tenant_id=a.tenant_id ORDER BY a.created_at DESC LIMIT 500"
      );
      return send3(res, 200, { animals: rows });
    }
    if (method === "GET" && path === "/api/v1/settlements") {
      const { rows } = await client.query(
        "SELECT s.*,o.status AS order_status,b.display_name AS buyer_name,COALESCE((SELECT SUM(p.amount_mxn) FROM settlement_payments p WHERE p.settlement_id=s.id AND p.status='confirmed'),0)::numeric AS paid_amount_mxn FROM commercial_settlements s JOIN orders o ON o.id=s.order_id AND o.tenant_id=s.tenant_id JOIN buyers b ON b.id=o.buyer_id AND b.tenant_id=o.tenant_id ORDER BY s.created_at DESC LIMIT 300"
      );
      return send3(res, 200, { settlements: rows });
    }
    if (method === "GET" && path === "/api/v1/carriers") {
      const { rows } = await client.query("SELECT * FROM carrier_profiles ORDER BY created_at DESC LIMIT 300");
      return send3(res, 200, { carriers: rows });
    }
    if (method === "GET" && path === "/api/v1/freight-quotes") {
      const { rows } = await client.query("SELECT * FROM freight_quotes ORDER BY created_at DESC LIMIT 300");
      return send3(res, 200, { quotes: rows });
    }
    if (method === "GET" && path === "/api/v1/regulatory-documents") {
      const { rows } = await client.query("SELECT * FROM regulatory_documents ORDER BY created_at DESC LIMIT 300");
      return send3(res, 200, { documents: rows });
    }
    if (method === "GET" && path === "/api/v1/producers") {
      return send3(res, 200, { producers: await listProducers(client) });
    }
    if (method === "POST" && path === "/api/v1/producers") {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      const producer = await createProducer(client, await readBody2(req));
      return send3(res, 201, { producer });
    }
    const producerVerify = path.match(/^\/api\/v1\/producers\/([0-9a-f-]+)\/verify$/);
    if (method === "POST" && producerVerify) {
      if (!requireRole(identity, adminRoles3, send3, res)) return;
      if (!uuid5.test(producerVerify[1])) return send3(res, 400, invalid("Invalid producer ID."));
      const input = await readBody2(req);
      if (!input.evidenceConfirmed || !input.evidenceUrl || !/^https:\/\//i.test(input.evidenceUrl)) return send3(res, 400, invalid("Admin must confirm original producer evidence and provide its URL."));
      const updated = await client.query(
        "UPDATE producers SET verification_status='verified',verification_evidence_url=$2,verified_by=$3,verified_at=now(),updated_at=now() WHERE id=$1 RETURNING *",
        [producerVerify[1], String(input.evidenceUrl).slice(0, 1e3), identity.userId]
      );
      if (!updated.rows[0]) return send3(res, 404, invalid("Producer not found."));
      return send3(res, 200, { producer: updated.rows[0] });
    }
    if (method === "POST" && path === "/api/v1/production-sites") {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      const site = await createProductionSite(client, await readBody2(req), identity.tenantId, identity.userId);
      return send3(res, 201, { site });
    }
    if (method === "GET" && path === "/api/v1/lots") {
      return send3(res, 200, { lots: await listLots(client) });
    }
    if (method === "POST" && path === "/api/v1/lots") {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      const lot = await createLot(client, await readBody2(req), identity.tenantId, identity.userId);
      return send3(res, 201, { lot });
    }
    const riskMatch = path.match(/^\/api\/v1\/lots\/([0-9a-f-]+)\/risk$/);
    if (method === "POST" && riskMatch) {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      if (!uuid5.test(riskMatch[1])) return send3(res, 400, invalid("Invalid lot ID."));
      const result = await assessLot(client, riskMatch[1], await readBody2(req), identity.tenantId, identity.userId);
      if (!result) return send3(res, 404, invalid("Production lot not found."));
      return send3(res, 200, result);
    }
    const traceMatch = path.match(/^\/api\/v1\/lots\/([0-9a-f-]+)\/trace$/);
    if (method === "GET" && traceMatch) {
      if (!uuid5.test(traceMatch[1])) return send3(res, 400, invalid("Invalid lot ID."));
      return send3(res, 200, { events: await listTraceability(client, traceMatch[1]) });
    }
    const updateLot = path.match(/^\/api\/v1\/lots\/([0-9a-f-]+)\/production-update$/);
    if (method === "POST" && updateLot) {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      if (!uuid5.test(updateLot[1])) return send3(res, 400, invalid("Invalid lot ID."));
      const input = await readBody2(req);
      const actual = Number(input.actualQuantity);
      const available = Number(input.availableQuantity);
      if (!Number.isFinite(actual) || actual < 0 || !Number.isFinite(available) || available < 0) return send3(res, 400, invalid("actualQuantity and availableQuantity must be non-negative numbers."));
      const allowedStatuses = ["planned", "in_production", "ready", "harvested", "stored", "partially_reserved", "sold", "lost", "closed"];
      if (input.status && !allowedStatuses.includes(input.status)) return send3(res, 400, invalid("Unsupported production lot status."));
      const result = await client.query(
        "UPDATE production_lots SET actual_quantity=$1,available_quantity=$2,status=COALESCE($3,status),updated_at=now() WHERE id=$4 AND reserved_quantity<=$2 RETURNING *",
        [actual, available, input.status || null, updateLot[1]]
      );
      if (!result.rows[0]) return send3(res, 409, invalid("Lot not found or available quantity is below reserved quantity."));
      await client.query(
        "INSERT INTO traceability_events(tenant_id,production_lot_id,event_type,payload,actor_user_id) VALUES($1,$2,'production_update',$3::jsonb,$4)",
        [identity.tenantId, updateLot[1], JSON.stringify({ actualQuantity: actual, availableQuantity: available, status: input.status || null }), identity.userId]
      );
      return send3(res, 200, { lot: result.rows[0] });
    }
    if (method === "GET" && path === "/api/v1/buyers") {
      return send3(res, 200, { buyers: await listBuyers(client) });
    }
    if (method === "POST" && path === "/api/v1/buyers") {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      return send3(res, 201, { buyer: await createBuyer(client, await readBody2(req)) });
    }
    const buyerVerify = path.match(/^\/api\/v1\/buyers\/([0-9a-f-]+)\/verify$/);
    if (method === "POST" && buyerVerify) {
      if (!requireRole(identity, adminRoles3, send3, res)) return;
      if (!uuid5.test(buyerVerify[1])) return send3(res, 400, invalid("Invalid buyer ID."));
      const input = await readBody2(req);
      if (!input.evidenceConfirmed || !input.evidenceUrl || !/^https:\/\//i.test(input.evidenceUrl)) return send3(res, 400, invalid("Admin must confirm original buyer evidence and provide its URL."));
      const updated = await client.query(
        "UPDATE buyers SET verification_status='verified',verification_evidence_url=$2,verified_by=$3,verified_at=now(),updated_at=now() WHERE id=$1 RETURNING *",
        [buyerVerify[1], String(input.evidenceUrl).slice(0, 1e3), identity.userId]
      );
      if (!updated.rows[0]) return send3(res, 404, invalid("Buyer not found."));
      return send3(res, 200, { buyer: updated.rows[0] });
    }
    if (method === "POST" && path === "/api/v1/demand") {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      const input = await readBody2(req);
      const result = await createRequirement(client, input, identity.tenantId);
      return send3(res, 201, { requirement: result });
    }
    if (method === "GET" && path === "/api/v1/matches") {
      return send3(res, 200, { matches: await getMatches(client) });
    }
    if (method === "GET" && path === "/api/v1/offers") {
      return send3(res, 200, { offers: await listOffers(client) });
    }
    if (method === "POST" && path === "/api/v1/offers") {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      const result = await createOffer(client, await readBody2(req), identity.tenantId);
      return send3(res, 201, { offer: result });
    }
    if (method === "POST" && path === "/api/v1/orders") {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      return send3(res, 201, { order: await createOrder(client, await readBody2(req), identity.tenantId) });
    }
    const orderTransition = path.match(/^\/api\/v1\/orders\/([0-9a-f-]+)$/);
    if (method === "PATCH" && orderTransition) {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      if (!uuid5.test(orderTransition[1])) return send3(res, 400, invalid("Invalid order ID."));
      const input = await readBody2(req);
      const order = await transitionOrder(client, orderTransition[1], input.status, identity.tenantId, identity.userId);
      if (!order) return send3(res, 404, invalid("Order not found."));
      return send3(res, 200, { order });
    }
    if (method === "GET" && path === "/api/v1/shipments") {
      return send3(res, 200, { shipments: await listShipments(client) });
    }
    if (method === "POST" && path === "/api/v1/shipments") {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      return send3(res, 201, { shipment: await createShipment(client, await readBody2(req), identity.tenantId) });
    }
    const shipmentEvent = path.match(/^\/api\/v1\/shipments\/([0-9a-f-]+)\/events$/);
    if (method === "POST" && shipmentEvent) {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      if (!uuid5.test(shipmentEvent[1])) return send3(res, 400, invalid("Invalid shipment ID."));
      const input = await readBody2(req);
      const shipment = await client.query("SELECT * FROM shipments WHERE id=$1", [shipmentEvent[1]]);
      if (!shipment.rows[0]) return send3(res, 404, invalid("Shipment not found."));
      const evaluation = assessShipmentEvent({
        eventType: input.eventType,
        temperatureC: input.temperatureC,
        minTemperatureC: shipment.rows[0].min_temperature_c,
        maxTemperatureC: shipment.rows[0].max_temperature_c,
        coldChainRequired: shipment.rows[0].cold_chain_required
      });
      const result = await recordShipmentEvent(client, shipmentEvent[1], input, identity.tenantId, identity.userId, evaluation);
      return send3(res, 201, result);
    }
    if (method === "GET" && path === "/api/v1/market-observations") {
      return send3(res, 200, { observations: await listMarketObservations(client, { commodity: url.searchParams.get("commodity") || void 0, limit: url.searchParams.get("limit") || 100 }) });
    }
    if (method === "POST" && path === "/api/v1/market-observations") {
      if (!requireRole(identity, writeRoles4, send3, res)) return;
      const input = await readBody2(req);
      const source = getSource(input.sourceCode);
      if (!source) return send3(res, 400, invalid("Unknown sourceCode. Use the published source registry."));
      if (input.sourceClass && input.sourceClass !== source.class) return send3(res, 400, invalid("sourceClass does not match the source registry."));
      if (source.url && !acceptedSourceUrl(source, input.sourceUrl)) return send3(res, 400, invalid("Evidence URL host does not match the selected source."));
      if (!source.url && !input.sourceUrl) return send3(res, 400, invalid("Evidence URL or document reference is required."));
      const result = await createMarketObservation(client, { ...input, sourceClass: source.class }, identity.tenantId);
      return send3(res, 201, { observation: result, sourceCaveat: source.caveat });
    }
    if (method === "GET" && path === "/api/v1/market-intelligence/official-production") {
      const statistics = await listOfficialProductionStatistics(client, {
        sourceCode: url.searchParams.get("sourceCode") || void 0,
        commodity: url.searchParams.get("commodity") || void 0,
        year: url.searchParams.get("year") || void 0,
        municipality: url.searchParams.get("municipality") || void 0,
        limit: url.searchParams.get("limit") || 100
      });
      return send3(res, 200, { statistics, scope: "shared_official_reference_data", sources: ["SIAP_AGRICULTURA", "SIAP_PECUARIO", "SIACON"] });
    }
    if (method === "GET" && path === "/api/v1/market-intelligence") {
      const [indicators, observations, officialProduction] = await Promise.all([
        client.query("SELECT * FROM economic_indicators ORDER BY period DESC LIMIT 100"),
        client.query("SELECT * FROM market_observations ORDER BY observed_on DESC LIMIT 100"),
        client.query("SELECT * FROM official_production_statistics ORDER BY reference_year DESC,commodity_name LIMIT 100")
      ]);
      return send3(res, 200, { indicators: indicators.rows, observations: observations.rows, officialProduction: officialProduction.rows, sources: sourceRegistry });
    }
    if (method === "GET" && path === "/api/v1/market-intelligence/inegi") {
      if (!requireRole(identity, adminRoles3, send3, res)) return;
      return send3(res, 200, { indicators: await fetchConfiguredInegi() });
    }
    if (method === "POST" && path === "/api/v1/market-intelligence/inegi/import") {
      if (!requireRole(identity, adminRoles3, send3, res)) return;
      const indicators = await fetchConfiguredInegi();
      const imported = [];
      for (const item of indicators) {
        if (item.status !== "connected") continue;
        const { series } = item;
        const result = await client.query(
          "INSERT INTO economic_indicators(tenant_id,source_code,source_url,indicator_code,indicator_name,period,geography,value,unit,published_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL) ON CONFLICT(source_code,indicator_code,period,geography) DO UPDATE SET value=EXCLUDED.value,unit=EXCLUDED.unit,imported_at=now() RETURNING *",
          [null, item.code, item.sourceUrl, item.indicatorId, item.label, series.period, series.geography, series.value, series.unit]
        );
        imported.push(result.rows[0]);
      }
      return send3(res, 200, { importedCount: imported.length, indicators: imported, connectorStatus: indicators.map(({ code, label, status, reason }) => ({ code, label, status, reason })) });
    }
    return send3(res, 404, invalid("NODALTRA Agro API route not found."));
  });
}

// src/worker.mjs
var SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()"
};
function createNodeResponse() {
  const headers = new Headers(SECURITY_HEADERS);
  let status = 200;
  let body = null;
  let ended = false;
  return {
    get writableEnded() {
      return ended;
    },
    setHeader(name, value) {
      headers.set(name, String(value));
    },
    getHeader(name) {
      return headers.get(name);
    },
    writeHead(code, extraHeaders = {}) {
      status = Number(code) || 200;
      for (const [name, value] of Object.entries(extraHeaders || {})) {
        if (value !== void 0 && value !== null) headers.set(name, String(value));
      }
      return this;
    },
    end(value = null) {
      body = value === void 0 ? null : value;
      ended = true;
      return this;
    },
    toResponse() {
      return new Response(body, { status, headers });
    }
  };
}
function send2(res, status, value, contentType = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": contentType, ...SECURITY_HEADERS });
  res.end(contentType.startsWith("application/json") ? JSON.stringify(value) : value);
}
async function readBody(request) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return {};
  const raw = await request.clone().text();
  if (!raw) return {};
  if (new TextEncoder().encode(raw).byteLength > 1e6) {
    throw new Error("Request too large. Maximum body size is 1 MB.");
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("Request body must contain valid JSON.");
  }
}
var AUTH_PATHS = /* @__PURE__ */ new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/bootstrap",
  "/api/v1/tenants/register"
]);
async function enforceAuthRateLimits(request, url, env) {
  if (request.method !== "POST" || !AUTH_PATHS.has(url.pathname)) return null;
  if (!env.AUTH_ACCOUNT_LIMITER || !env.AUTH_EDGE_LIMITER) {
    return new Response(JSON.stringify({ error: "Authentication rate limiting is not configured." }), {
      status: 503,
      headers: { "Content-Type": "application/json; charset=utf-8", "Retry-After": "60", ...SECURITY_HEADERS }
    });
  }
  const edgeKey = request.headers.get("CF-Connecting-IP") || "unknown-client";
  const edgeDecision = await env.AUTH_EDGE_LIMITER.limit({ key: "auth-edge:" + edgeKey });
  if (!edgeDecision.success) {
    return new Response(JSON.stringify({ error: "Too many authentication requests. Try again later." }), {
      status: 429,
      headers: { "Content-Type": "application/json; charset=utf-8", "Retry-After": "60", ...SECURITY_HEADERS }
    });
  }
  let input = {};
  try {
    input = await request.clone().json();
  } catch {
  }
  const accountIdentity = [
    url.pathname,
    String(input.tenantSlug || "").trim().toLowerCase(),
    String(input.email || "").trim().toLowerCase()
  ].join(":");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(accountIdentity));
  const accountKey = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const accountDecision = await env.AUTH_ACCOUNT_LIMITER.limit({ key: "auth-account:" + accountKey });
  if (!accountDecision.success) {
    return new Response(JSON.stringify({ error: "Too many authentication attempts for this account. Try again later." }), {
      status: 429,
      headers: { "Content-Type": "application/json; charset=utf-8", "Retry-After": "60", ...SECURITY_HEADERS }
    });
  }
  return null;
}
async function health() {
  const settings = { ...readiness(), databaseConfigured: true };
  let databaseConnected = false;
  if (settings.databaseConfigured) {
    try {
      await getPool().query("SELECT 1");
      databaseConnected = true;
    } catch {
      databaseConnected = false;
    }
  }
  const ready = databaseConnected && settings.saasConfigured;
  return new Response(JSON.stringify({
    status: ready ? "ok" : "degraded",
    product: "NODALTRA Agro & Livestock OS",
    apiVersion: "v1",
    databaseConfigured: settings.databaseConfigured,
    databaseConnected,
    saasConfigured: settings.saasConfigured,
    bootstrapConfigured: settings.bootstrapConfigured,
    tenantRegistrationEnabled: settings.tenantRegistrationEnabled,
    inegiConfigured: settings.inegiConfigured
  }), {
    status: ready ? 200 : 503,
    headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS }
  });
}
var worker_default = {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const authLimitResponse = await enforceAuthRateLimits(request, url, env);
      if (authLimitResponse) return authLimitResponse;
      const needsDatabase = url.pathname === "/api/health" || url.pathname.startsWith("/api/v1/");
      if (needsDatabase && !env.HYPERDRIVE?.connectionString) {
        return new Response(JSON.stringify({ error: "Hyperdrive binding is not configured." }), {
          status: 503,
          headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS }
        });
      }
      if (url.pathname === "/api/health") {
        return await withRequestDatabase(env.HYPERDRIVE.connectionString, health);
      }
      if (url.pathname.startsWith("/api/v1/")) {
        return await withRequestDatabase(env.HYPERDRIVE.connectionString, async () => {
          const req = {
            method: request.method,
            headers: Object.fromEntries(request.headers.entries())
          };
          if (!req.headers.host) req.headers.host = url.host;
          const res = createNodeResponse();
          const handled = await handleAgriApi({ req, res, url, readBody: () => readBody(request), send: send2 });
          if (!handled && !res.writableEnded) {
            send2(res, 404, { error: "NODALTRA Agro API route not found." });
          }
          return res.toResponse();
        });
      }
      if (url.pathname.startsWith("/api/")) {
        return new Response(JSON.stringify({
          error: "This legacy endpoint is disabled. Use the Agro & Livestock API v1."
        }), {
          status: 410,
          headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS }
        });
      }
      if (request.method === "GET" || request.method === "HEAD") {
        const assetRequest = url.pathname === "/" ? new Request(new URL("/agro.html", request.url), request) : request;
        const assetResponse = await env.ASSETS.fetch(assetRequest);
        const headers = new Headers(assetResponse.headers);
        for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
          if (name !== "Cache-Control") headers.set(name, value);
        }
        return new Response(assetResponse.body, {
          status: assetResponse.status,
          statusText: assetResponse.statusText,
          headers
        });
      }
      return new Response(JSON.stringify({ error: "Method not allowed." }), {
        status: 405,
        headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS }
      });
    } catch (error) {
      const status = error?.code ? 500 : 400;
      const message = status === 500 ? "Internal server error. Check Worker logs." : error.message || "Request failed.";
      console.error("[nodaltra-worker]", request.method, new URL(request.url).pathname, error?.stack || error);
      return new Response(JSON.stringify({ error: message }), {
        status,
        headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS }
      });
    }
  }
};
export {
  worker_default as default
};
