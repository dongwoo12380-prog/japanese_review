# 일본어 복습 (웹앱)

개인용 일본어 복습 웹앱이에요. iPhone·iPad 사파리에서 홈 화면에 추가해서 써요.

- 단어 카드는 양방향이에요. 정답을 보고 ○ △ ✕로 직접 채점해요.
  - 복습 간격은 1·3·7·14·30·60일이고, 60일 복습까지 맞히면 졸업해요.
- 문법은 JLPT 유형 문제로 복습해요.
  - 복습 간격은 1·4·10·25·60일이고, 그다음은 마스터로 넘어가 120일마다 확인해요.
  - 하루 상한은 30문항이에요.
- 복습 간격은 직전 복습일부터 세요. 7일 이상 간격은 ±15% 안에서 가장 한가한 날로 잡아요.
- 문제 문장의 단어를 누르면 뜻이 나오고, [+]를 누르면 단어장에 들어가요.
- 기록은 비공개 GitHub 저장소(`progress.json`)에 자동으로 동기화돼요.

## 저장소 구성

| 저장소 | 공개 | 내용 |
|---|---|---|
| 앱 저장소 (이 폴더) | 공개, GitHub Pages | 앱 코드, 글꼴, 임시 데이터 |
| 데이터 저장소 | **비공개** | `progress.json`(학습 기록), `content/*.json`(책 데이터) |

책 데이터는 이 앱 저장소에 넣지 않아요.

## 로컬에서 실행

```
python -m http.server 8765 --directory webapp
```

http://localhost:8765 을 열어요.

## 책 데이터 형식 (`content/*.json`)

```json
{
  "packId": "n3-yuhadayo",
  "title": "유하다요 JLPT N3",
  "courses": [
    {
      "id": "n3-vocab", "title": "N3 단어", "kind": "vocab",
      "days": [
        { "id": "n3-vocab-d16-1", "number": 16, "part": 1, "pages": "102",
          "words": [ { "id": "経験|けいけん", "word": "経験", "reading": "けいけん", "meaning": "경험" } ] }
      ]
    },
    {
      "id": "n3-grammar", "title": "N3 문법", "kind": "grammar",
      "days": [
        { "id": "n3-grammar-d1", "number": 1,
          "grammar": [ {
            "id": "n3g-josa-07", "category": "조사", "number": 7, "title": "しか", "meaning": "~밖에",
            "description": "…", "tip": "…", "connection": "…", "page": 201,
            "examples": [ { "jp": "…", "ko": "…" } ],
            "questions": [ {
              "id": "…", "type": "blank | star | passage",
              "prompt": "…（　　）…", "choices": ["…","…","…","…"], "answer": 0,
              "passage": { "id": "…", "title": "…", "text": "…［19］…" }, "number": 19,
              "translation": "빈칸에 정답을 넣은 한국어 해석",
              "choicesKo": ["…","…","…","…"],
              "explanation": "문맥상 알맞은 표현은 {c0} しか이다. …",
              "expressions": [ { "jp": "…", "ko": "…" } ],
              "glosses": [ { "t": "残っていなかった", "d": "残る", "r": "のこる", "m": "남다" } ],
              "grammarIds": ["…"],
              "source": { "name": "…", "date": "…", "url": "…" }
            } ]
          } ] }
      ]
    }
  ]
}
```

- 단어 `id`는 `표기|읽기`예요. 같은 단어가 여러 Day에 나오면 같은 id를 써서 카드 하나로 관리해요.
- 선택지는 화면에서 섞여요. 그래서 해설의 선택지 번호는 `{c0}`~`{c3}`(데이터상 순서)로 쓰면 화면 번호로 바뀌어요.
- `glosses`는 누를 수 있는 단어 목록이에요. `t`는 문장에 나온 형태, `d`는 사전형이에요. `hideInList: true`는 해설의 단어 목록에서 빼요.
- 날짜를 앞당겨 보는 테스트 도구는 설정 맨 아래에 있어요.

## 글꼴

Pretendard, Pretendard JP, Noto Sans JP, Zen Kaku Gothic New, BIZ UDPGothic은 모두 SIL Open Font License 1.1이에요. 라이선스 파일은 `fonts/*/LICENSE`에 있어요.
