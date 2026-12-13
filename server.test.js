const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const test = require("node:test");
const { CONSENT_VERSION, COURSE_ITEMS, createApp } = require("./server");

async function startTestServer(t) {
	const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "strive-responses-"));
	const databasePath = path.join(temporaryDirectory, "responses.sqlite");
	const { app, database } = createApp({ databasePath });
	const server = app.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(async () => {
		await new Promise((resolve, reject) => {
			server.close((error) => error ? reject(error) : resolve());
		});
		database.close();
		fs.rmSync(temporaryDirectory, { recursive: true, force: true });
	});

	return {
		database,
		url: `http://127.0.0.1:${server.address().port}`
	};
}

function consentedSubmission(courseItemId, kind, answers) {
	return {
		courseItemId,
		kind,
		schemaVersion: 1,
		consentAccepted: true,
		consentVersion: CONSENT_VERSION,
		answers
	};
}

function correctQuizAnswers(questions) {
	const answers = {};
	for (const question of questions) {
		if (question.multiChoice) {
			answers[question.multiChoice.field] = question.multiChoice.choices.map((choice) => ({
				choice,
				label: `Choice ${choice}`
			}));
			continue;
		}
		for (const [field, expected] of Object.entries(question.fields)) {
			if (Object.hasOwn(expected, "choice")) {
				answers[field] = { choice: expected.choice, label: `Choice ${expected.choice}` };
			} else if (Object.hasOwn(expected, "value")) {
				answers[field] = { value: expected.value, label: `Value ${expected.value}` };
			} else {
				answers[field] = String(expected.number);
			}
		}
	}
	return answers;
}

test("saves a consented knowledge-check attempt and increments the participant attempt number", async (t) => {
	const { database, url } = await startTestServer(t);
	const body = consentedSubmission(
		"module-2-lesson-1-knowledge-check",
		"knowledge_check",
		{ answer: "900" }
	);

	const first = await fetch(`${url}/api/submissions`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body)
	});
	assert.equal(first.status, 201);
	const firstResult = await first.json();
	assert.deepEqual(firstResult.score, { earned: 1, possible: 1 });
	const participantCookie = first.headers.get("set-cookie").split(";")[0];

	const second = await fetch(`${url}/api/submissions`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Cookie: participantCookie
		},
		body: JSON.stringify(body)
	});
	assert.equal(second.status, 201);
	const secondResult = await second.json();
	assert.equal(secondResult.attemptNumber, 2);
	assert.equal(database.prepare("SELECT COUNT(*) AS count FROM participants").get().count, 1);
	assert.equal(database.prepare("SELECT COUNT(*) AS count FROM answers").get().count, 2);
});

test("requires explicit consent and rejects unknown question fields without writing data", async (t) => {
	const { database, url } = await startTestServer(t);
	const noConsent = consentedSubmission(
		"module-2-lesson-1-knowledge-check",
		"knowledge_check",
		{ answer: "900" }
	);
	noConsent.consentAccepted = false;
	const rejectedConsent = await fetch(`${url}/api/submissions`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(noConsent)
	});
	assert.equal(rejectedConsent.status, 400);

	const unknownQuestion = await fetch(`${url}/api/submissions`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(consentedSubmission(
			"module-2-lesson-1-knowledge-check",
			"knowledge_check",
			{ answer: "900", q999: "unexpected" }
		))
	});
	assert.equal(unknownQuestion.status, 400);
	assert.equal(database.prepare("SELECT COUNT(*) AS count FROM submissions").get().count, 0);
});

test("scores quizzes on the server and stores typed answers", async (t) => {
	const { database, url } = await startTestServer(t);
	const answers = correctQuizAnswers(COURSE_ITEMS["module-1-diagnostic-quiz"].questions);
	const response = await fetch(`${url}/api/submissions`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(consentedSubmission("module-1-diagnostic-quiz", "quiz", answers))
	});
	assert.equal(response.status, 201);
	const result = await response.json();
	assert.deepEqual(result.score, { earned: 15, possible: 15 });

	const savedRadioAnswer = database.prepare(`
		SELECT answer_json FROM answers WHERE submission_id = ? AND question_id = 'q1'
	`).get(result.submissionId);
	assert.deepEqual(JSON.parse(savedRadioAnswer.answer_json), { choice: 2, label: "Choice 2" });
});

test("scores the multi-select budgeting question and stores optional survey choices", async (t) => {
	const { database, url } = await startTestServer(t);
	const quizAnswers = correctQuizAnswers(COURSE_ITEMS["module-2-budgeting-quiz"].questions);
	const quizResponse = await fetch(`${url}/api/submissions`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(consentedSubmission("module-2-budgeting-quiz", "quiz", quizAnswers))
	});
	assert.equal(quizResponse.status, 201);
	const quizResult = await quizResponse.json();
	assert.deepEqual(quizResult.score, { earned: 9, possible: 9 });

	const surveyAnswers = {};
	for (let question = 1; question <= 20; question += 1) {
		if (question !== 9) surveyAnswers[`q${question}`] = `test answer ${question}`;
	}
	surveyAnswers.q9 = [
		{ choice: 2, label: "Financial management" },
		{ choice: 4, label: "Education" }
	];
	const surveyResponse = await fetch(`${url}/api/submissions`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Cookie: quizResponse.headers.get("set-cookie").split(";")[0]
		},
		body: JSON.stringify(consentedSubmission("module-1-feedback-survey", "survey", surveyAnswers))
	});
	assert.equal(surveyResponse.status, 201);
	const surveyResult = await surveyResponse.json();
	assert.equal(surveyResult.score, null);
	const savedSurveyAnswer = database.prepare(`
		SELECT answer_json FROM answers WHERE submission_id = ? AND question_id = 'q9'
	`).get(surveyResult.submissionId);
	assert.deepEqual(JSON.parse(savedSurveyAnswer.answer_json), surveyAnswers.q9);
});

test("serves index.html at the site root", async (t) => {
	const { url } = await startTestServer(t);
	const homeResponse = await fetch(url);
	assert.equal(homeResponse.status, 200);
	assert.match(await homeResponse.text(), /<title>STRIVE Independent Learning Front Page<\/title>/);
});

test("does not expose response records through the HTTP API", async (t) => {
	const { url } = await startTestServer(t);
	const response = await fetch(`${url}/api/submissions`);
	assert.equal(response.status, 404);
	assert.equal((await fetch(`${url}/server.js`)).status, 404);
	assert.equal((await fetch(`${url}/package.json`)).status, 404);
	assert.equal((await fetch(`${url}/First%20lesson%20page/STRIVE%20Module%201%20Quiz.html`)).status, 200);
});

test("scores the five knowledge-check answer formats consistently", () => {
	assert.deepEqual(
		COURSE_ITEMS["module-2-lesson-1-knowledge-check"].score({ answer: "$900" }),
		{ earned: 1, possible: 1 }
	);
	assert.deepEqual(
		COURSE_ITEMS["module-2-lesson-2-knowledge-check"].score({ answer: "In case of emergencies" }),
		{ earned: 1, possible: 1 }
	);
	assert.deepEqual(
		COURSE_ITEMS["module-2-lesson-3-knowledge-check"].score({ answer: "every month" }),
		{ earned: 1, possible: 1 }
	);
	assert.deepEqual(
		COURSE_ITEMS["module-2-lesson-4-knowledge-check"].score({ answer: "14" }),
		{ earned: 1, possible: 1 }
	);
	assert.deepEqual(
		COURSE_ITEMS["module-2-lesson-4-knowledge-check"].score({ answer: "15" }),
		{ earned: 0, possible: 1 }
	);
	assert.deepEqual(
		COURSE_ITEMS["module-2-lesson-5-knowledge-check"].score({ answer: "1,000" }),
		{ earned: 0, possible: 1 }
	);
});

test("rejects excessively long answer values", async (t) => {
	const { url } = await startTestServer(t);
	const response = await fetch(`${url}/api/submissions`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(consentedSubmission(
			"module-2-lesson-3-knowledge-check",
			"knowledge_check",
			{ answer: "x".repeat(4001) }
		))
	});
	assert.equal(response.status, 400);
});
