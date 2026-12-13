'use strict';

require('should');

var iob = require('../lib/iob');

// Regression tests for splitTimespan (lib/iob/history.js). A temp basal longer than 30 min is
// cut into 30-min chunks. With one shared splitFound flag per pass, when the second-to-last
// chunk crosses a basal schedule change, the final chunk (up to 30 min) is dropped in the same
// pass and its insulin vanishes from IOB. A per-segment flag keeps it.
describe('IOB temp basal splitting', function() {

    // local wall-clock time on a fixed day; the splitter works in local minutes
    function local(h, m) { return new Date(2026, 5, 15, h, m, 0, 0); }

    function temp(start, rate, duration) {
        var ts = start.toISOString();
        return [
            { _type: 'TempBasalDuration', 'duration (min)': duration, timestamp: ts },
            { _type: 'TempBasal', temp: 'absolute', rate: rate, timestamp: ts }
        ];
    }

    function iobAt(clock, temps, basalprofile) {
        var history = [].concat.apply([], temps).sort(function(a, b) {
            return new Date(b.timestamp) - new Date(a.timestamp);
        });
        return iob({
            clock: clock.toISOString(),
            history: history,
            profile: {
                dia: 5,
                basalprofile: basalprofile,
                current_basal: 1,
                max_daily_basal: 1
            }
        })[0].iob;
    }

    var onGrid = [
        { i: 0, start: '00:00:00', rate: 1, minutes: 0 },
        { i: 1, start: '11:30:00', rate: 0.5, minutes: 690 }
    ];

    it('should not lose the tail of a 60-min temp that crosses a basal change', function() {
        var clock = local(12, 40);
        var oneTemp = iobAt(clock, [temp(local(11, 10), 3, 60)], onGrid);
        var sameDeliveryAsTwo = iobAt(clock, [temp(local(11, 10), 3, 30), temp(local(11, 40), 3, 30)], onGrid);
        oneTemp.should.equal(sameDeliveryAsTwo);
    });

    it('should not lose the tail of a 180-min temp whose second-to-last chunk crosses a change', function() {
        var clock = local(14, 30);
        var lateChange = [
            { i: 0, start: '00:00:00', rate: 1, minutes: 0 },
            { i: 1, start: '13:30:00', rate: 0.5, minutes: 810 }
        ];
        var oneTemp = iobAt(clock, [temp(local(11, 10), 2, 180)], lateChange);
        var halves = [];
        for (var k = 0; k < 6; k++) { halves.push(temp(new Date(local(11, 10).getTime() + k * 30 * 60000), 2, 30)); }
        oneTemp.should.equal(iobAt(clock, halves, lateChange));
    });

    it('should give a 30-min temp positive IOB (smoke test)', function() {
        var clock = local(12, 0);
        var t = iobAt(clock, [temp(local(11, 10), 3, 30)], onGrid);
        t.should.be.greaterThan(0);
    });
});
