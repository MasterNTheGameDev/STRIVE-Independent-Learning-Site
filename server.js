const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const { DEFAULT_DATABASE_PATH, openDatabase } = require("./database");

const ROOT = __dirname;
const CONSENT_VERSION = "hosted-response-v2";
const COOKIE_NAME = "strive_test_participant";
const MAX_ANSWER_LENGTH = 4000;
const MAX_REVIEW_POSTS_PER_WINDOW = 5;
const REVIEW_POST_WINDOW_MS = 15 * 60 * 1000;
const MAX_REVIEW_USERNAME_LENGTH = 40;
const MAX_REVIEW_TEXT_LENGTH = 2000;
const MAX_REVIEWS_TO_RETURN = 50;

const MODULE_1_QUIZ_ANSWERS = [
	{ fields: { q1: { choice: 2 } } },
	{ fields: { q2: { choice: 2 } } },
	{ fields: { "q3-answer": { number: 20 } } },
	{ fields: { "q4-needs": { value: "1" }, "q4-wants": { value: "2" }, "q4-savings": { value: "3" } } },
	{ fields: { "q5-answer": { number: 300 } } },
	{ fields: { "q6-answer": { number: 45 } } },
	{ fields: { "q7-part-time": { value: "3" }, "q7-full-time": { value: "2" }, "q7-contract": { value: "1" } } },
	{ fields: { q8: { choice: 3 } } },
	{ fields: { q9: { choice: 3 } } },
	{ fields: { q10: { choice: 3 } } },
	{ fields: { q11: { choice: 2 } } },
	{ fields: { q12: { choice: 3 } } },
	{ fields: { q13: { choice: 4 } } },
	{ fields: { "q14-needs": { value: "2" }, "q14-wants": { value: "3" }, "q14-savings": { value: "1" } } },
	{ fields: { q15: { choice: 3 } } }
];

const MODULE_2_QUIZ_ANSWERS = [
	{ fields: { q1: { choice: 3 } } },
	{ fields: { q2: { choice: 3 } } },
	{ fields: { q3: { choice: 5 } } },
	{ fields: { "q4-needs": { value: "1" }, "q4-wants": { value: "2" }, "q4-savings": { value: "3" } } },
	{ fields: { "q5-needs": { number: 2125 }, "q5-wants": { number: 1275 }, "q5-savings": { number: 850 } } },
	{ fields: { q6: { choice: 2 } } },
	{ multiChoice: { field: "q7", choices: [4, 5, 7, 8, 10, 11, 14, 15] } },
	{ fields: { q8: { choice: 3 } } },
	{ fields: { q9: { choice: 3 } } }
];

const quiz1AllowedFields = [
	"q1", "q2", "q3-answer", "q4-needs", "q4-wants", "q4-savings",
	"q5-answer", "q6-answer", "q7-part-time", "q7-full-time", "q7-contract",
	"q8", "q9", "q10", "q11", "q12", "q13", "q14-needs", "q14-wants",
	"q14-savings", "q15"
];
const quiz2AllowedFields = [
	"q1", "q2", "q3", "q4-needs", "q4-wants", "q4-savings",
	"q5-needs", "q5-wants", "q5-savings", "q6", "q7", "q8", "q9"
];

function numberedFields(count) {
	return Array.from({ length: count }, (_, index) => `q${index + 1}`);
}

const COURSE_ITEMS = {
	"module-2-lesson-1-knowledge-check": {
		kind: "knowledge_check",
		allowedFields: ["answer"],
		requiredFields: ["answer"],
		score(answer) {
			const amount = parseAmount(answer.answer);
			return amount === null ? null : { earned: amount <= 900 ? 1 : 0, possible: 1 };
		}
	},
	"module-2-lesson-2-knowledge-check": {
		kind: "knowledge_check",
		allowedFields: ["answer"],
		requiredFields: ["answer"],
		score(answer) {
			const response = answer.answer.trim().toLowerCase();
			return { earned: /emergenc|unexpected/.test(response) ? 1 : 0, possible: 1 };
		}
	},
	"module-2-lesson-3-knowledge-check": {
		kind: "knowledge_check",
		allowedFields: ["answer"],
		requiredFields: ["answer"],
		score(answer) {
			const response = answer.answer.trim().toLowerCase().replace(/\s+/g, " ");
			const correct = /^(monthly|every month|once a month|each month)$/.test(response);
			return { earned: correct ? 1 : 0, possible: 1 };
		}
	},
	"module-2-lesson-4-knowledge-check": {
		kind: "knowledge_check",
		allowedFields: ["answer"],
		requiredFields: ["answer"],
		score(answer) {
			const day = Number(answer.answer.trim());
			const valid = /^\d{1,2}$/.test(answer.answer.trim()) && day >= 1 && day < 15;
			return { earned: valid ? 1 : 0, possible: 1 };
		}
	},
	"module-2-lesson-5-knowledge-check": {
		kind: "knowledge_check",
		allowedFields: ["answer"],
		requiredFields: ["answer"],
		score(answer) {
			const amount = parseAmount(answer.answer);
			return amount === null ? null : { earned: amount <= 900 ? 1 : 0, possible: 1 };
		}
	},
	"module-1-diagnostic-quiz": {
		kind: "quiz",
		allowedFields: quiz1AllowedFields,
		requiredFields: quiz1AllowedFields,
		questions: MODULE_1_QUIZ_ANSWERS
	},
	"module-2-budgeting-quiz": {
		kind: "quiz",
		allowedFields: quiz2AllowedFields,
		requiredFields: quiz2AllowedFields.filter((field) => field !== "q7"),
		questions: MODULE_2_QUIZ_ANSWERS
	},
	"module-1-feedback-survey": {
		kind: "survey",
		allowedFields: numberedFields(20),
		requiredFields: [
			...numberedFields(20).slice(0, 8),
			...numberedFields(20).slice(9)
		]
	},
	"module-2-feedback-survey": {
		kind: "survey",
		allowedFields: numberedFields(13),
		requiredFields: [...numberedFields(6), "q9"]
	}
};

function parseAmount(value) {
	const normalized = value.trim().replace(/[$,\s]/g, "");
	if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
	return Number(normalized);
}

function isPlainObject(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateAnswerValue(value) {
	if (typeof value === "string") {
		return value.length <= MAX_ANSWER_LENGTH;
	}

	if (Array.isArray(value)) {
		return value.length <= 30 && value.every(validateAnswerValue);
	}

	if (!isPlainObject(value)) return false;

	if (Number.isInteger(value.choice)) {
		return value.choice > 0
			&& value.choice <= 50
			&& typeof value.label === "string"
			&& value.label.length <= 500
			&& Object.keys(value).every((key) => key === "choice" || key === "label");
	}

	return Object.keys(value).length === 2
		&& typeof value.value === "string"
		&& value.value.length <= 500
		&& typeof value.label === "string"
		&& value.label.length <= 500
		&& Object.keys(value).every((key) => key === "value" || key === "label");
}

function answerMatches(answer, expected) {
	if (Object.hasOwn(expected, "number")) {
		const amount = parseAmount(typeof answer === "string" ? answer : "");
		return amount !== null && amount === expected.number;
	}
	if (!isPlainObject(answer)) return false;
	if (Object.hasOwn(expected, "choice")) return answer.choice === expected.choice;
	if (Object.hasOwn(expected, "value")) return answer.value === expected.value;
	return false;
}

function calculateQuizScore(questions, answers) {
	const earned = questions.reduce((total, question) => {
		if (question.multiChoice) {
			const { field, choices } = question.multiChoice;
			const submitted = answers[field];
			if (!Array.isArray(submitted)) return total;
			const selected = submitted
				.filter((answer) => isPlainObject(answer) && Number.isInteger(answer.choice))
				.map((answer) => answer.choice)
				.sort((a, b) => a - b);
			const expected = choices.slice().sort((a, b) => a - b);
			const isCorrect = selected.length === expected.length
				&& selected.every((choice, index) => choice === expected[index]);
			return total + (isCorrect ? 1 : 0);
		}

		const fields = Object.entries(question.fields);
		const correct = fields.filter(([field, expected]) => answerMatches(answers[field], expected)).length;
		return total + correct / fields.length;
	}, 0);

	return { earned: Number(earned.toFixed(4)), possible: questions.length };
}

function participantIdFromCookie(request) {
	const cookieHeader = request.headers.cookie || "";
	const cookie = cookieHeader.split(";").map((part) => part.trim())
		.find((part) => part.startsWith(`${COOKIE_NAME}=`));
	if (!cookie) return null;
	const value = cookie.slice(COOKIE_NAME.length + 1);
	return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
		? value
		: null;
}

function createApp({
	databasePath = process.env.STRIVE_DB_PATH || DEFAULT_DATABASE_PATH,
	allowedOrigins = process.env.STRIVE_ALLOWED_ORIGINS || ""
} = {}) {
	const allowedOriginSet = new Set(
		(Array.isArray(allowedOrigins) ? allowedOrigins : allowedOrigins.split(","))
			.map((origin) => origin.trim())
			.filter(Boolean)
	);
	const trustedProxyHops = process.env.TRUST_PROXY_HOPS;
	let parsedHops = null;
	if (trustedProxyHops) {
		parsedHops = Number(trustedProxyHops);
		if (!Number.isInteger(parsedHops) || parsedHops < 1) {
			throw new Error("TRUST_PROXY_HOPS must be a positive integer.");
		}
	}

	const database = openDatabase(databasePath);
	const app = express();
	const reviewPostAttempts = new Map();
	app.disable("x-powered-by");
	if (parsedHops !== null) {
		app.set("trust proxy", parsedHops);
	}
	app.use((request, response, next) => {
		response.setHeader("X-Content-Type-Options", "nosniff");
		response.setHeader("X-Frame-Options", "DENY");
		response.setHeader("Referrer-Policy", "no-referrer");
		next();
	});
	app.use((request, response, next) => {
		const origin = request.get("Origin");
		if (!origin) return next();
		const requestOrigin = `${request.protocol}://${request.get("host")}`;
		const isSameOrigin = origin === requestOrigin;
		if (!isSameOrigin && !allowedOriginSet.has(origin)) {
			return response.status(403).json({ error: "This site is not allowed to use the course API." });
		}

		response.vary("Origin");
		response.setHeader("Access-Control-Allow-Origin", origin);
		response.setHeader("Access-Control-Allow-Credentials", "true");
		response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
		response.setHeader("Access-Control-Allow-Headers", "Content-Type");
		if (request.method === "OPTIONS") return response.sendStatus(204);
		return next();
	});
	app.use(express.json({ limit: "256kb", strict: true }));

	app.get("/api/health", (request, response) => {
		response.setHeader("Cache-Control", "no-store");
		response.json({ status: "ok", mode: "course-api" });
	});

	app.get("/api/reviews", (request, response) => {
		const total = database.prepare("SELECT COUNT(*) AS count FROM course_reviews").get().count;
		const reviews = database.prepare(`
			SELECT id, username, rating, review_text AS reviewText, created_at AS createdAt
			FROM course_reviews
			ORDER BY created_at DESC, id DESC
			LIMIT ?
		`).all(MAX_REVIEWS_TO_RETURN);
		response.setHeader("Cache-Control", "no-store");
		return response.json({ reviews, total });
	});

	app.post("/api/reviews", (request, response) => {
		const body = request.body;
		if (!isPlainObject(body)
			|| Object.keys(body).some((key) => !["username", "rating", "reviewText"].includes(key))
			|| typeof body.username !== "string"
			|| !Number.isInteger(body.rating)
			|| typeof body.reviewText !== "string") {
			return response.status(400).json({ error: "Enter a username, a rating, and review text." });
		}

		const username = body.username.trim();
		const reviewText = body.reviewText.trim();
		if (!username || username.length > MAX_REVIEW_USERNAME_LENGTH) {
			return response.status(400).json({ error: "Username must be 1 to 40 characters." });
		}
		if (body.rating < 1 || body.rating > 10) {
			return response.status(400).json({ error: "Rating must be between 1 and 10." });
		}
		if (!reviewText || reviewText.length > MAX_REVIEW_TEXT_LENGTH) {
			return response.status(400).json({ error: "Review must be 1 to 2,000 characters." });
		}

		const now = Date.now();
		const cutoff = now - REVIEW_POST_WINDOW_MS;
		const recentPosts = (reviewPostAttempts.get(request.ip) || []).filter((postedAt) => postedAt > cutoff);
		if (recentPosts.length >= MAX_REVIEW_POSTS_PER_WINDOW) {
			reviewPostAttempts.set(request.ip, recentPosts);
			return response.status(429).json({ error: "Too many reviews submitted. Please try again later." });
		}
		if (!reviewPostAttempts.has(request.ip) && reviewPostAttempts.size >= 5000) {
			for (const [ip, timestamps] of reviewPostAttempts) {
				const activeTimestamps = timestamps.filter((postedAt) => postedAt > cutoff);
				if (activeTimestamps.length === 0) reviewPostAttempts.delete(ip);
				else reviewPostAttempts.set(ip, activeTimestamps);
			}
			if (reviewPostAttempts.size >= 5000) {
				return response.status(503).json({ error: "Review posting is temporarily busy. Please try again later." });
			}
		}

		const review = {
			id: crypto.randomUUID(),
			username,
			rating: body.rating,
			reviewText,
			createdAt: new Date(now).toISOString()
		};
		try {
			database.prepare(`
				INSERT INTO course_reviews (id, username, rating, review_text, created_at)
				VALUES (?, ?, ?, ?, ?)
			`).run(review.id, review.username, review.rating, review.reviewText, review.createdAt);
		} catch (error) {
			console.error("Could not save course review:", error.message);
			return response.status(500).json({ error: "The review could not be saved." });
		}

		recentPosts.push(now);
		reviewPostAttempts.set(request.ip, recentPosts);
		response.setHeader("Cache-Control", "no-store");
		return response.status(201).json({ review });
	});

	app.post("/api/submissions", (request, response) => {
		const body = request.body;
		if (!isPlainObject(body)) {
			return response.status(400).json({ error: "A JSON submission is required." });
		}

		const definition = COURSE_ITEMS[body.courseItemId];
		if (!definition || body.kind !== definition.kind) {
			return response.status(400).json({ error: "Unknown course item or submission type." });
		}
		if (body.schemaVersion !== 1) {
			return response.status(400).json({ error: "Unsupported response schema version." });
		}
		if (body.consentAccepted !== true || body.consentVersion !== CONSENT_VERSION) {
			return response.status(400).json({ error: "Consent to course response storage is required." });
		}
		if (!isPlainObject(body.answers) || Object.keys(body.answers).length === 0) {
			return response.status(400).json({ error: "At least one answer is required." });
		}

		const answerKeys = Object.keys(body.answers);
		if (answerKeys.some((key) => !definition.allowedFields.includes(key))) {
			return response.status(400).json({ error: "The submission contains an unknown question." });
		}
		if (definition.requiredFields.some((key) => !Object.hasOwn(body.answers, key))) {
			return response.status(400).json({ error: "Please complete all required questions." });
		}
		if (answerKeys.some((key) => !validateAnswerValue(body.answers[key]))) {
			return response.status(400).json({ error: "One or more answers have an unsupported format or length." });
		}
		if (definition.kind === "knowledge_check" && typeof body.answers.answer !== "string") {
			return response.status(400).json({ error: "Knowledge-check answers must be text." });
		}

		let score = null;
		if (definition.questions) {
			score = calculateQuizScore(definition.questions, body.answers);
		} else if (definition.score) {
			score = definition.score(body.answers);
			if (!score) {
				return response.status(400).json({ error: "The knowledge-check answer has an invalid format." });
			}
		}

		const timestamp = new Date().toISOString();
		let participantId = participantIdFromCookie(request);
		if (!participantId || !database.prepare("SELECT 1 FROM participants WHERE id = ?").get(participantId)) {
			participantId = crypto.randomUUID();
		}

		const submissionId = crypto.randomUUID();
		const createSubmission = database.transaction(() => {
			database.prepare(
				"INSERT OR IGNORE INTO participants (id, created_at) VALUES (?, ?)"
			).run(participantId, timestamp);

			const previousAttempts = database.prepare(
				"SELECT COUNT(*) AS count FROM submissions WHERE participant_id = ? AND course_item_id = ?"
			).get(participantId, body.courseItemId).count;
			const attemptNumber = previousAttempts + 1;

			database.prepare(`
				INSERT INTO submissions (
					id, participant_id, course_item_id, submission_kind,
					schema_version, attempt_number, score_earned, score_possible,
					consent_version, consented_at, submitted_at
				) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)
			`).run(
				submissionId,
				participantId,
				body.courseItemId,
				definition.kind,
				attemptNumber,
				score ? score.earned : null,
				score ? score.possible : null,
				CONSENT_VERSION,
				timestamp,
				timestamp
			);

			const insertAnswer = database.prepare(
				"INSERT INTO answers (submission_id, question_id, answer_json) VALUES (?, ?, ?)"
			);
			for (const [questionId, answer] of Object.entries(body.answers)) {
				insertAnswer.run(submissionId, questionId, JSON.stringify(answer));
			}

			return attemptNumber;
		});

		try {
			const attemptNumber = createSubmission();
			response.setHeader(
				"Set-Cookie",
				`${COOKIE_NAME}=${participantId}; HttpOnly; SameSite=${process.env.NODE_ENV === "production" ? "None; Secure" : "Strict"}; Path=/; Max-Age=31536000`
			);
			response.setHeader("Cache-Control", "no-store");
			return response.status(201).json({
				submissionId,
				attemptNumber,
				score
			});
		} catch (error) {
			console.error("Could not save course submission:", error.message);
			return response.status(500).json({ error: "The submission could not be saved." });
		}
	});

	app.use("/api", (request, response) => {
		response.status(404).json({ error: "API route not found." });
	});

	app.get("/", (request, response) => {
		response.sendFile(path.join(ROOT, "index.html"));
	});

	const serveCourseFiles = express.static(ROOT, {
		dotfiles: "deny",
		index: false,
		maxAge: 0
	});
	app.use((request, response, next) => {
		if (request.method !== "GET") return next();
		let requestedPath;
		try {
			requestedPath = decodeURIComponent(request.path);
		} catch {
			return response.status(400).send("Invalid path.");
		}

		const extension = path.extname(requestedPath).toLowerCase();
		const isCoursePage = extension === ".html";
		const isSharedScript = requestedPath === "/response-client.js";
		const isApiConfig = requestedPath === "/api-config.js";
		const isReviewClient = requestedPath === "/review-client.js";
		const isCourseStyle = requestedPath === "/styles.css";
		const isMedia = [".png", ".jpg", ".jpeg", ".svg", ".webp", ".mp4"].includes(extension);
		if (!isCoursePage && !isSharedScript && !isApiConfig && !isReviewClient && !isCourseStyle && !isMedia) {
			return next();
		}
		return serveCourseFiles(request, response, next);
	});

	app.use((request, response) => {
		response.status(404).send("Not found.");
	});

	app.use((error, request, response, next) => {
		if (response.headersSent) return next(error);
		const status = Number.isInteger(error.status) ? error.status : 500;
		if (status >= 500) console.error("Local server error:", error.message);
		response.status(status).json({
			error: status === 400 ? "Invalid request body." : "The course API could not process the request."
		});
	});

	return { app, database };
}

if (require.main === module) {
	const port = Number(process.env.PORT) || 3000;
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error("PORT must be a valid TCP port.");
	}
	const host = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
	const { app } = createApp();
	app.listen(port, host, () => {
		console.log(`STRIVE course API listening on ${host}:${port}`);
		console.log(`Course responses database: ${process.env.STRIVE_DB_PATH || DEFAULT_DATABASE_PATH}`);
	});
}

module.exports = {
	CONSENT_VERSION,
	COURSE_ITEMS,
	calculateQuizScore,
	createApp
};
