# 클래스 대장 · FC ONLINE 엑셀 즉시 분석기

빌드 없이 GitHub Pages나 로컬(`index.html` 더블클릭)에서 그대로 동작합니다.

## 폴더 구조

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 구조 |
| `css/style.css` | 스타일 |
| `js/utils.js` | 공통 유틸 (숫자 변환, HTML 이스케이프 등) |
| `js/constants.js` | 특성 사전, 가중치, 클래스 풀, 능력치 순서, 강화 보너스 |
| `js/state.js` | 앱 상태 |
| `js/names.js` | 영문 → 공식 한글 선수명 (이름 맵 백그라운드 로드) |
| `js/reader.js` | .xlsx/.xlsm/.csv 읽기 |
| `js/schema.js` | **양식 인식**: 헤더 이름으로 열을 찾아 표준 행으로 변환 |
| `js/evaluate.js` | Trait 해독, 역할/점수/등급, 평가 문구, 총평 |
| `js/render.js` | 테이블, 상세 패널, 총평 탭 |
| `js/process.js` | +3 보정 → 강화 보너스 → 평가 → 화면/CSV 행 |
| `js/app.js` | 업로드, 시트/클래스 선택, 이벤트 |
| `data/player_names.js` | 선수명 맵 (경량화본) |
| `tools/compact_name_map.py` | 선수명 맵 JSON → 경량 JS 변환 |

## 지원 양식

열 위치가 아니라 **헤더 이름**으로 값을 찾습니다. 열 순서가 바뀌거나, 위에 제목 줄이 있거나, 다른 열이 섞여 있어도 됩니다.

- DB 원본 (`players` 시트: firstname, surname, overallrating, acceleration …)
- 리뷰 시트 (`Total` 등: pnm, season_cd, trait_KR …) → 파일명의 클래스 코드(예: `883_…`)를 기본 선택, 다른 시즌은 "클래스" 메뉴에서 선택
- 한글 헤더 시트 / CSV (이름, 급여, 오버롤, 가속력 …)

새 양식의 헤더 이름이 다르면 `js/schema.js`의 `FIELD_DEFS` / `AUX_DEFS`에 이름만 추가하면 됩니다.

## 선수명 맵 갱신

```
python tools/compact_name_map.py player_name_map.json data/player_names.js
```
