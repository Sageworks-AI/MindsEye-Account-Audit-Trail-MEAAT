// Split templates for 1..4 panes. S6: accepts a per-pane weights array in
// template order (focal first). Mirrors space/js/templates.mjs exactly.
// Focus rule: with 2, 3 or 4 panes the focal pane takes 600/1000 of the
// long axis, so the viewport centre is always inside it (L6). With 3 or 4
// panes the smalls share the remaining 400/1000 by their own weights.
// n=1 and n=2 ignore weights.
#ifndef SPACE_CPP_TEMPLATES_HPP
#define SPACE_CPP_TEMPLATES_HPP

#include "fixed.hpp"
#include "apportion.hpp"

namespace space {

struct Rect { int64_t x, y, w, h; };

// All rects use the whole span and respect the gutter. weights may be null
// (all panes weighted 1) or an array of at least `n` positive int64s.
// Returns false on apportion failure, unknown n, or invalid weights.
inline bool build_template(int32_t n, int64_t W, int64_t H, int64_t gutter,
                           const int64_t* weights, Rect* out) {
    if (!out || n < 1 || n > 4) return false;
    if (W <= 0 || H <= 0 || gutter < 0) return false;

    int64_t wbuf[4] = {1, 1, 1, 1};
    if (weights) {
        for (int32_t i = 0; i < n; ++i) wbuf[i] = weights[i] > 0 ? weights[i] : 1;
    }

    if (n == 1) {
        out[0] = Rect{0, 0, W, H};
        return true;
    }
    if (n == 2) {
        int64_t parts[2];
        int64_t large[2] = {600, 400};
        if (W >= H) {
            if (!apportion(W - gutter, large, 2, parts)) return false;
            out[0] = Rect{0, 0, parts[0], H};
            out[1] = Rect{parts[0] + gutter, 0, parts[1], H};
        } else {
            if (!apportion(H - gutter, large, 2, parts)) return false;
            out[0] = Rect{0, 0, W, parts[0]};
            out[1] = Rect{0, parts[0] + gutter, W, parts[1]};
        }
        return true;
    }
    if (n == 3) {
        int64_t small[2] = {wbuf[1], wbuf[2]};
        if (small[0] <= 0) small[0] = 1;
        if (small[1] <= 0) small[1] = 1;
        if (W >= H) {
            int64_t lw[2];
            int64_t large[2] = {600, 400};
            if (!apportion(W - gutter, large, 2, lw)) return false;
            int64_t hh[2];
            if (!apportion(H - gutter, small, 2, hh)) return false;
            out[0] = Rect{0, 0, lw[0], H};
            out[1] = Rect{lw[0] + gutter, 0, lw[1], hh[0]};
            out[2] = Rect{lw[0] + gutter, hh[0] + gutter, lw[1], hh[1]};
        } else {
            int64_t lh[2];
            int64_t large[2] = {600, 400};
            if (!apportion(H - gutter, large, 2, lh)) return false;
            int64_t ww[2];
            if (!apportion(W - gutter, small, 2, ww)) return false;
            out[0] = Rect{0, 0, W, lh[0]};
            out[1] = Rect{0, lh[0] + gutter, ww[0], lh[1]};
            out[2] = Rect{ww[0] + gutter, lh[0] + gutter, ww[1], lh[1]};
        }
        return true;
    }
    // n == 4: focal pane takes 600/1000 of the long axis; the three smalls
    // stack in the remaining 400/1000, sharing it by their own weights.
    int64_t smalls[3] = {wbuf[1], wbuf[2], wbuf[3]};
    int64_t large[2] = {600, 400};
    if (W >= H) {
        int64_t lw[2], hs[3];
        if (!apportion(W - gutter, large, 2, lw)) return false;
        if (!apportion(H - 2 * gutter, smalls, 3, hs)) return false;
        out[0] = Rect{0, 0, lw[0], H};
        out[1] = Rect{lw[0] + gutter, 0, lw[1], hs[0]};
        out[2] = Rect{lw[0] + gutter, hs[0] + gutter, lw[1], hs[1]};
        out[3] = Rect{lw[0] + gutter, hs[0] + hs[1] + 2 * gutter, lw[1], hs[2]};
    } else {
        int64_t lh[2], ws[3];
        if (!apportion(H - gutter, large, 2, lh)) return false;
        if (!apportion(W - 2 * gutter, smalls, 3, ws)) return false;
        out[0] = Rect{0, 0, W, lh[0]};
        out[1] = Rect{0, lh[0] + gutter, ws[0], lh[1]};
        out[2] = Rect{ws[0] + gutter, lh[0] + gutter, ws[1], lh[1]};
        out[3] = Rect{ws[0] + ws[1] + 2 * gutter, lh[0] + gutter, ws[2], lh[1]};
    }
    return true;
}

} // namespace space

#endif
