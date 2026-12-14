(function () {
	const form = document.querySelector("#review-form");
	const reviewList = document.querySelector("#review-list");
	const reviewCount = document.querySelector("#review-count");
	const status = document.querySelector("#review-status");
	const storageNotice = document.querySelector("#review-mode-notice");
	const submitButton = form.querySelector('button[type="submit"]');
	const apiBaseUrl = (window.STRIVE_API_BASE_URL || "").trim().replace(/\/+$/, "");
	const localStorageMode = !apiBaseUrl;
	const localReviewsKey = "strive-course-reviews-v1";
	const maxVisibleReviews = 50;
	let totalReviews = 0;
	let visibleReviews = [];

	function setStatus(message, state) {
		status.textContent = message;
		status.className = state ? `submission-status submission-status-${state}` : "submission-status";
	}

	function isValidReview(review) {
		return review !== null
			&& typeof review === "object"
			&& typeof review.id === "string"
			&& typeof review.username === "string"
			&& review.username.trim().length > 0
			&& review.username.length <= 40
			&& Number.isInteger(review.rating)
			&& review.rating >= 1
			&& review.rating <= 10
			&& typeof review.reviewText === "string"
			&& review.reviewText.trim().length > 0
			&& review.reviewText.length <= 2000
			&& typeof review.createdAt === "string"
			&& Number.isFinite(Date.parse(review.createdAt));
	}

	function readLocalReviews() {
		let serializedReviews;
		try {
			serializedReviews = window.localStorage.getItem(localReviewsKey);
		} catch {
			throw new Error("Browser storage is unavailable. Try opening the site in a normal browser window.");
		}
		if (serializedReviews === null) return [];

		let reviews;
		try {
			reviews = JSON.parse(serializedReviews);
		} catch {
			throw new Error("Saved browser reviews could not be read. Clear this site's saved data to reset them.");
		}
		if (!Array.isArray(reviews) || !reviews.every(isValidReview)) {
			throw new Error("Saved browser reviews have an invalid format. Clear this site's saved data to reset them.");
		}
		return reviews;
	}

	function reviewElement(review) {
		const item = document.createElement("li");
		const article = document.createElement("article");
		article.className = "forum-post";

		const header = document.createElement("header");
		header.className = "forum-post-header";
		const avatar = document.createElement("div");
		avatar.className = "forum-avatar";
		avatar.setAttribute("aria-hidden", "true");
		avatar.textContent = review.username.trim().slice(0, 2).toUpperCase();

		const author = document.createElement("div");
		const username = document.createElement("h3");
		username.textContent = review.username;
		const date = document.createElement("p");
		date.className = "forum-post-date";
		date.textContent = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" })
			.format(new Date(review.createdAt));
		author.append(username, date);

		const rating = document.createElement("span");
		rating.className = "forum-post-label forum-review-rating";
		rating.setAttribute("aria-label", `Rating: ${review.rating} out of 10`);
		rating.textContent = String(review.rating);
		header.append(avatar, author, rating);

		const content = document.createElement("div");
		content.className = "forum-post-content";
		const text = document.createElement("p");
		text.textContent = review.reviewText;
		content.append(text);
		article.append(header, content);
		item.append(article);
		return item;
	}

	function renderReviews(reviews, total) {
		if (!Array.isArray(reviews) || !Number.isInteger(total) || !reviews.every(isValidReview)) {
			throw new Error("The course API or browser storage returned invalid reviews.");
		}

		totalReviews = total;
		visibleReviews = reviews.slice().sort((first, second) => (
			Date.parse(second.createdAt) - Date.parse(first.createdAt)
			|| second.id.localeCompare(first.id)
		)).slice(0, maxVisibleReviews);
		reviewList.replaceChildren();
		if (visibleReviews.length === 0) {
			const empty = document.createElement("li");
			empty.className = "forum-empty";
			empty.textContent = "No reviews yet. Be the first to share your experience.";
			reviewList.append(empty);
		} else {
			visibleReviews.forEach((review) => reviewList.append(reviewElement(review)));
		}
		updateReviewCount();
	}

	function updateReviewCount() {
		if (visibleReviews.length < totalReviews) {
			reviewCount.textContent = `Showing latest ${visibleReviews.length} of ${totalReviews} reviews`;
		} else {
			reviewCount.textContent = `${totalReviews} ${totalReviews === 1 ? "review" : "reviews"}`;
		}
	}

	async function readApiResponse(response) {
		try {
			return await response.json();
		} catch {
			throw new Error("The course API returned HTML or invalid JSON. Check the API URL and deployment.");
		}
	}

	async function loadReviews() {
		if (localStorageMode) {
			storageNotice.textContent = "Temporary browser-only mode: reviews are saved in this browser and remain after refresh until this site's data is cleared. Other visitors will not see them.";
			const reviews = readLocalReviews();
			renderReviews(reviews, reviews.length);
			return;
		}

		storageNotice.textContent = "Shared API mode: reviews are published for all visitors. Usernames are self-selected and unverified. The API temporarily uses an IP address to limit spam; it is not saved with your review.";
		const response = await fetch(`${apiBaseUrl}/api/reviews`, { credentials: "include" });
		const result = await readApiResponse(response);
		if (!response.ok) throw new Error(result.error || "Reviews could not be loaded.");
		renderReviews(result.reviews, result.total);
	}

	form.addEventListener("submit", async function (event) {
		event.preventDefault();
		if (!form.reportValidity()) return;

		const username = form.elements.username.value.trim();
		const reviewText = form.elements.reviewText.value.trim();
		const ratingValue = Number(form.elements.rating.value);
		if (!username || username.length > 40 || !reviewText || reviewText.length > 2000
			|| !Number.isInteger(ratingValue) || ratingValue < 1 || ratingValue > 10) {
			setStatus("Enter a username, a rating from 1 to 10, and review text within the listed limits.", "error");
			return;
		}

		submitButton.disabled = true;
		setStatus(localStorageMode ? "Saving in this browser…" : "Submitting your review…");
		try {
			const review = {
				id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
				username,
				rating: ratingValue,
				reviewText,
				createdAt: new Date().toISOString()
			};

			if (localStorageMode) {
				const reviews = readLocalReviews();
				reviews.unshift(review);
				try {
					window.localStorage.setItem(localReviewsKey, JSON.stringify(reviews));
				} catch {
					throw new Error("Could not save this review in browser storage. Storage may be disabled or full.");
				}
				renderReviews(reviews, reviews.length);
				setStatus("Saved in this browser only. Other visitors will not see this review.", "success");
			} else {
				const response = await fetch(`${apiBaseUrl}/api/reviews`, {
					method: "POST",
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ username, rating: ratingValue, reviewText })
				});
				const result = await readApiResponse(response);
				if (!response.ok) throw new Error(result.error || "Your review could not be submitted.");
				renderReviews([result.review, ...visibleReviews], totalReviews + 1);
				setStatus("Your review is now posted.", "success");
			}

			form.reset();
		} catch (error) {
			setStatus(error.message || "The review could not be saved.", "error");
		} finally {
			submitButton.disabled = false;
		}
	});

	if (localStorageMode) {
		window.addEventListener("storage", function (event) {
			if (event.key !== localReviewsKey && event.key !== null) return;
			try {
				const reviews = readLocalReviews();
				renderReviews(reviews, reviews.length);
			} catch (error) {
				setStatus(error.message, "error");
			}
		});
	}

	loadReviews().then(function () {
		setStatus("");
	}).catch(function (error) {
		setStatus(error.message || "Reviews could not be loaded.", "error");
	});
})();
