// 테스트에서 Python 조각·스크립트를 실행할 때 쓰는 공용 설정입니다.
// Windows에서는 `python3`가 스토어 별칭이라 `python`을 쓰고, 한글 SQL·소스를 읽을 수 있도록 UTF-8 모드를 켭니다.
const { delimiter } = require('node:path');

const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

// extra.PYTHONPATH가 있으면 기존 PYTHONPATH 앞에 플랫폼 구분자로 붙입니다.
function pyEnv(extra = {}) {
  const env = { ...process.env, PYTHONUTF8: '1', ...extra };
  if (extra.PYTHONPATH) env.PYTHONPATH = [extra.PYTHONPATH, process.env.PYTHONPATH].filter(Boolean).join(delimiter);
  return env;
}

module.exports = { PY, pyEnv };
