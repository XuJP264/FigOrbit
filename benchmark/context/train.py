"""Fit one regularized linear model on historical references, with weak negatives."""
import json
import sys
from pathlib import Path
from sklearn.linear_model import LogisticRegression

rows = json.loads(Path(sys.argv[1]).read_text())
X, y = [r['features'] for r in rows], [r['target'] for r in rows]
fit = LogisticRegression(class_weight='balanced',  tol=1e-9, max_iter=1000).fit(X, y)
result = {'bias':round(float(fit.intercept_[0]),8),
          'weights':[round(float(w),8) for w in fit.coef_[0]]}
Path(sys.argv[2]).write_text(json.dumps(result,indent=2)+'\n')
print(len(rows),sum(y),len(set(r['key'] for r in rows)))
