@@ -59,10 +59,11 @@
       return { shapeClass, scale: makeRational(num, den), effectiveBodyCpt };
     }
   }
-  return {
-    error: `pane ${rectCpt.w}x${rectCpt.h}cpt too small for STRIP shape at MIN_BODY (${minBodyCpt}cpt)`,
-    law: 'L4',
-  };
+  // No page shape fits at readable size: the pane shows its paper's summary
+  // tier instead, set at exactly the minimum body size (never scaled below
+  // it, so L4 still holds). Focusing the pane gives it the large slot and
+  // its full paper.
+  return { shapeClass: 'STRIP', scale: makeRational(1n, 1n), effectiveBodyCpt: minBodyCpt, summaryOnly: true };
 }
 
 function pickTier(rectCpt) {
@@ -165,12 +166,14 @@
     if (shapePick.error) {
       return { error: `pane ${i}: ${shapePick.error}`, law: shapePick.law };
     }
-    const tier = pickTier(rect);
+    const tier = shapePick.summaryOnly ? 'summary' : pickTier(rect);
 
     const rowsUpperBound = rowsUpperFor(p, archetype);
-    const pagination = paginate({
-      rows: rowsUpperBound, shapeClass: shapePick.shapeClass, archetype,
-    });
+    // A summary-only pane is one block of totals, not pages: it holds all
+    // its rows in a single span (row counts still sum exactly, L11).
+    const pagination = shapePick.summaryOnly
+      ? { pages: [{ from: 0, to: rowsUpperBound }] }
+      : paginate({ rows: rowsUpperBound, shapeClass: shapePick.shapeClass, archetype });
     if (pagination.error) {
       return { error: `pane ${i}: ${pagination.error}`, law: 'L11' };
     }
