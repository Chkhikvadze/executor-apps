import { engineId, isRecord } from "./catalog.ts";

// One row per engine: id, tool name (the id in camelCase), main query parameter, description.
// A tool's `query` is sent under the main query parameter: the first parameter of the engine's
// search_query group in SerpApi's Playground. It is null, and the tool takes `params` only, when
// the engine needs more than one parameter to say what to look for, such as both ends of a route.
// The description then names what the engine needs.
// Executor's tool search matches descriptions and shows their first 200 characters, so each one
// starts with what is distinct about the engine and, for an ID, where it comes from.
export const engines: readonly [string, string, string | null, string][] = [
  ["google", "google", "q", "Google Search, the full results page: organic results, AI Overview, answer boxes, knowledge graph, ads, related questions. Results are large; googleLight is the compact Google search."],
  ["google_light", "googleLight", "q", "Google Search, light: fast, compact Google web search results. Organic results, knowledge graph, related questions and searches, top stories."],
  ["google_related_questions", "googleRelatedQuestions", "next_page_token", "More Google People Also Ask questions. next_page_token comes from a question in the related_questions block of google results. Returns the questions Google reveals under that one."],
  ["google_about_this_result", "googleAboutThisResult", "q", "Google's About This Result panel for a website: what Google says about the source and the topic. query is the site's URL, such as https://www.starbucks.com/."],
  ["google_ads", "googleAds", "q", "Google Ads: the sponsored results of a Google search page, retrieved at a higher rate than the google engine gets them. Needs location in params."],
  ["google_forums", "googleForums", "q", "Google Forums tab: forum and discussion threads matching a query, with titles, dates and links."],
  ["google_places_sites", "googlePlacesSites", "q", "Google's Places sites tab: directories, guides and comparison sites for a local query such as restaurants in Lyon, with links, snippets, places and ratings."],
  ["google_images", "googleImages", "q", "Google Images results."],
  ["google_images_light", "googleImagesLight", "q", "Faster, lighter Google Images results."],
  ["google_images_related_content", "googleImagesRelatedContent", "related_content_id", "Related content for one Google Images result. related_content_id comes from google_images results. Returns related images with titles, links and sources, and related searches."],
  ["google_reverse_image", "googleReverseImage", "q", "Google reverse image search: pages that show a given picture, with inline images and sometimes a knowledge graph. Needs image_url in params; query is optional text to add to the search."],
  ["google_videos", "googleVideos", "q", "Google Videos results."],
  ["google_videos_light", "googleVideosLight", "q", "Google Videos Light: the fastest Google Videos results, with titles, links, thumbnails, snippets and upload dates."],
  ["google_short_videos", "googleShortVideos", "q", "Google Short Videos tab: short-form videos with titles, links, thumbnails, sources and durations."],
  ["google_news", "googleNews", "q", "Google News results (use topic_token or publication_token to browse topics and publishers)."],
  ["google_news_light", "googleNewsLight", "q", "Google News Light: the fastest Google news results for a query, with title, snippet, source, date and link, plus top stories."],
  ["google_maps", "googleMaps", "q", "Google Maps search: places and businesses on Google Maps. Pass ll as @lat,lng,zoomz to anchor it; use place_id for one place."],
  ["google_maps_autocomplete", "googleMapsAutocomplete", "q", "Google Maps suggestions for a partial query. Place suggestions carry coordinates and an address. Needs ll as @lat,lng,zoomz in params."],
  ["google_maps_reviews", "googleMapsReviews", "data_id", "Reviews of one Google Maps place. data_id comes from google_maps results (or pass place_id in params). Returns reviews with ratings and authors, and review topics; order them with sort_by."],
  ["google_maps_contributor_reviews", "googleMapsContributorReviews", "contributor_id", "Every review by one Google Maps contributor. contributor_id is the number in a google.com/maps/contrib/<id> URL, also given in google_maps_reviews results."],
  ["google_maps_photos", "googleMapsPhotos", "data_id", "Photos of one Google Maps place. data_id comes from google_maps results. Returns full-size images and thumbnails with who posted them; category_id in params picks a category."],
  ["google_maps_photo_meta", "googleMapsPhotoMeta", "data_id", "Who took one Google Maps photo, when and where. data_id is the photo's own ID from google_maps_photos results, not a place's."],
  ["google_maps_posts", "googleMapsPosts", "data_id", "Posts published by one business on Google Maps. data_id comes from google_maps results. Returns each post's title, description and link."],
  ["google_maps_directions", "googleMapsDirections", null, "Google Maps directions: the routes between two places. Needs a start and an end in params: start_addr and end_addr, or coordinates (start_coords, end_coords) or a place's data ID (start_data_id, end_data_id). travel_mode is a number: 0 driving, 3 transit, 2 walking, 1 cycling."],
  ["google_maps_traffic", "googleMapsTraffic", "bbox", "Live Google Maps traffic incidents in a map area: road closures, construction and crashes with coordinates. query is the area's top-left and bottom-right corners, such as 47.68,-122.42,47.58,-122.27."],
  ["google_maps_table_reservation", "googleMapsTableReservation", "reservation_token", "Table reservation slots for one restaurant on Google Maps. reservation_token comes from serpapi_google_maps_table_reservation_link in google_maps results. Returns times, party sizes and booking providers."],
  ["google_maps_order_providers", "googleMapsOrderProviders", "kgmid", "Delivery and pickup services for one Google Maps place. kgmid is the provider_id of a place in google_maps results. Returns each provider's link, times and fees."],
  ["google_local", "googleLocal", "q", "Google Local results: businesses matching a query, with phone numbers, addresses, hours and GPS coordinates. Set location in params."],
  ["google_local_services", "googleLocalServices", "q", "Google Local Services ads: providers of a service in a US area, with phone numbers, ratings and hours. query is a service from Google's list, such as electrician. Needs data_cid in params: the Google CID of the city or district, from google_maps results."],
  ["google_shopping", "googleShopping", "q", "Google Shopping product results."],
  ["google_shopping_light", "googleShoppingLight", "q", "Google Shopping Light: the fastest Google Shopping results, with title, price, rating, source and link."],
  ["google_shopping_filters", "googleShoppingFilters", "q", "The filters Google Shopping offers for a query: each option's text, input type and the shoprs value to pass to google_shopping."],
  ["google_product", "googleProduct", "product_id", "One Google Shopping product page. product_id comes from google_shopping results (their immersive_product_page_token also works, as page_token in params). Returns stores and prices, price insights, specifications, reviews and variants."],
  ["google_immersive_product", "googleImmersiveProduct", "page_token", "Google's product popup for one shopping result. page_token is immersive_product_page_token from google_shopping results. Returns product details and stores; more_stores in params returns up to 13."],
  ["google_jobs", "googleJobs", "q", "Google Jobs listings."],
  ["google_jobs_listing", "googleJobsListing", "q", "More on one Google Jobs posting. query is the job_id from google_jobs results. Returns ratings and related links only."],
  ["google_scholar", "googleScholar", "q", "Google Scholar papers and citations."],
  ["google_scholar_author", "googleScholarAuthor", "author_id", "A Google Scholar author's page. author_id comes from the authors in google_scholar results, or a scholar.google.com/citations?user=<id> URL. Returns articles, the cited-by table and co-authors."],
  ["google_scholar_cite", "googleScholarCite", "q", "Ready-made citations for one paper, in MLA, APA, Chicago and other styles. query is the result_id of a google_scholar result."],
  ["google_scholar_case_law", "googleScholarCaseLaw", "case_id", "One court case from Google Scholar. case_id comes from google_scholar results of a case law search (set with as_sdt). Returns court, dates, short citations and case numbers."],
  ["google_finance", "googleFinance", "q", "Google Finance quotes and market data for a ticker like GOOGL:NASDAQ."],
  ["google_finance_autocomplete", "googleFinanceAutocomplete", "q", "Google Finance suggestions for a partial name or ticker: matching stocks, indexes, funds, currencies and futures with exchange, price and price movement."],
  ["google_finance_markets", "googleFinanceMarkets", "trend", "Google Finance market overview: index values and price movements, with related news. query is the trend to show, and indexes is the only value accepted now."],
  ["google_trends", "googleTrends", "q", "Google Trends interest over time, by region, related queries (set data_type)."],
  ["google_trends_autocomplete", "googleTrendsAutocomplete", "q", "Google Trends suggestions for a partial query: matching search terms and topics, each with its title, type and the query value Google Trends uses for it."],
  ["google_trends_trending_now", "googleTrendsTrendingNow", "geo", "Google Trends Trending Now: what a country or region is searching for right now, with a news_page_token per trend for google_trends_news. query is the location code, such as US; hours in params sets how far back."],
  ["google_trends_news", "googleTrendsNews", "page_token", "News articles behind one trending search. page_token is news_page_token from google_trends_trending_now results. Returns each article's title, link and source."],
  ["google_flights", "googleFlights", null, "Google Flights. Needs departure_id, arrival_id and outbound_date, and either return_date for a round trip or type 2 for one way."],
  ["google_flights_autocomplete", "googleFlightsAutocomplete", "q", "Google Flights suggestions for a partial place name: matching cities, regions and airports. Use it to find departure_id and arrival_id values for the Google Flights engines."],
  ["google_flights_calendar", "googleFlightsCalendar", null, "Google Flights price calendar: the price of a route on each date in a range. Needs departure_id and arrival_id (airport codes such as CDG and AUS); date_range_start and date_range_end bound the dates."],
  ["google_flights_deals", "googleFlightsDeals", "departure_id", "Google Flights deals from an origin: destinations with prices and dates. query is the departure airport code, such as AUS, or several separated by commas. To describe the trip in words, set the engine's own query parameter in params."],
  ["google_travel_explore", "googleTravelExplore", "departure_id", "Google Travel Explore: destinations reachable from an origin, with flight prices. query is the departure airport code, such as AUS. Narrow with arrival_area_id, month, travel_duration or interest in params."],
  ["google_hotels", "googleHotels", "q", "Google Hotels. Needs check_in_date and check_out_date."],
  ["google_hotels_autocomplete", "googleHotelsAutocomplete", "q", "Google Hotels suggestions for a partial destination or property name."],
  ["google_hotels_photos", "googleHotelsPhotos", "property_token", "Photos of one hotel or rental on Google Hotels, by section. property_token comes from google_hotels results."],
  ["google_hotels_reviews", "googleHotelsReviews", "property_token", "Guest reviews of one hotel or rental on Google Hotels. property_token comes from google_hotels results. Filter with category_token or source_number and order with sort_by in params."],
  ["google_hotels_price_calendar", "googleHotelsPriceCalendar", "property_token", "Nightly prices of one hotel across a range of dates, from Google Hotels. property_token comes from google_hotels results. Needs start_date and end_date as YYYY-MM-DD in params."],
  ["google_events", "googleEvents", "q", "Google Events listings."],
  ["google_event_details", "googleEventDetails", "event_token", "One Google event in full. event_token comes from events_results in google results. Returns date, venue, address, ticket information, description and a map."],
  ["google_autocomplete", "googleAutocomplete", "q", "Google search suggestions for a partial query."],
  ["google_play", "googlePlay", "q", "Google Play Store apps, by search query or, with none, the store's sections and charts. Games, movies and books have engines of their own."],
  ["google_play_product", "googlePlayProduct", "product_id", "One Google Play item with its reviews. product_id comes from google_play results. Needs store in params: apps, movies, tv, books or audiobooks."],
  ["google_play_games", "googlePlayGames", "q", "Google Play Games store: games by search query or, with none, the store's sections and charts, with title, link, rating and description."],
  ["google_play_movies", "googlePlayMovies", "q", "Google Play Movies store: movies by search query or, with none, the store's sections and charts, with title, link, rating and description."],
  ["google_play_books", "googlePlayBooks", "q", "Google Play Books store: books by title, author or ISBN or, with no query, the store's sections and charts, with title, link, rating and description."],
  ["google_lens", "googleLens", "url", "Google Lens visual search of an image. query is the image's URL. Returns visual matches, related content and organic results; type in params picks all (the default), exact_matches or visual_matches, and q adds search text."],
  ["google_ai_mode", "googleAiMode", "q", "Google AI Mode answer for a question."],
  ["google_ai_overview", "googleAiOverview", "page_token", "A Google AI Overview that Google loads separately from its results page. page_token is ai_overview.page_token from google results and expires within a minute. Returns text blocks and references."],
  ["google_gemini", "googleGemini", "q", "Google Gemini's answer to a prompt: text blocks, references, places, products and follow-up questions. Continue the conversation with subsequent_request_token in params."],
  ["google_patents", "googlePatents", "q", "Google Patents search."],
  ["google_patents_details", "googlePatentsDetails", "patent_id", "One patent in full from Google Patents. patent_id comes from google_patents results, such as patent/US11734097B1/en. Returns title, abstract, inventors, assignees and claims."],
  ["google_books", "googleBooks", "q", "Google Books: books, magazines and newspapers matching a query, with titles, authors, publication dates and snippets. Operators such as inauthor: and isbn: work."],
  ["google_sports", "googleSports", "kgmid", "Google Sports results for one game, league or team. kgmid is its Knowledge Graph ID, from google results. Needs sp (the sport, such as ft or bs) and type (game, league or team) in params."],
  ["google_translate", "googleTranslate", "text", "Google Translate: the translation of a text, with the detected language and sentence pairs. Needs from and to language codes in params, such as en and es."],
  ["google_ads_transparency_center", "googleAdsTransparencyCenter", "advertiser_id", "Google Ads Transparency Center: the ads an advertiser has run on Google. advertiser_id is the AR... ID in an adstransparency.google.com advertiser URL. To search by text such as a domain, leave query out and set text in params."],
  ["google_ads_transparency_center_ad_details", "googleAdsTransparencyCenterAdDetails", null, "One ad from the Google Ads Transparency Center: advertiser, ad text, image and link. Needs advertiser_id (AR...) and creative_id (CR...), as in an adstransparency.google.com/advertiser/<AR...>/creative/<CR...> URL."],
  ["bing", "bing", "q", "Bing web search."],
  ["bing_copilot", "bingCopilot", "q", "Bing Copilot's answer to a question: text blocks, tables and references."],
  ["bing_images", "bingImages", "q", "Bing Images results."],
  ["bing_reverse_image", "bingReverseImage", "image_url", "Bing reverse image search: pages with a given picture, similar-looking images, recognized text and image information. query is the image's URL."],
  ["bing_news", "bingNews", "q", "Bing News results."],
  ["bing_videos", "bingVideos", "q", "Bing Videos results."],
  ["bing_maps", "bingMaps", "q", "Bing Maps place search."],
  ["bing_shopping", "bingShopping", "q", "Bing Shopping product results: title, link, thumbnail, price and seller."],
  ["bing_product", "bingProduct", "product_token", "One Bing Shopping product in detail. product_token comes from bing_shopping results. Returns title, link, price and reviews."],
  ["duckduckgo", "duckduckgo", "q", "DuckDuckGo web search."],
  ["duckduckgo_light", "duckduckgoLight", "q", "DuckDuckGo Light: the fastest DuckDuckGo web results, with organic results, ads and knowledge graph."],
  ["duckduckgo_news", "duckduckgoNews", "q", "DuckDuckGo News results for a query, by region (kl) and date (df)."],
  ["duckduckgo_images", "duckduckgoImages", "q", "DuckDuckGo Images results: titles, original images, thumbnails, sizes and sources, with size, color, image_type, layout and license filters."],
  ["duckduckgo_maps", "duckduckgoMaps", "q", "DuckDuckGo Maps place results: title, address, rating, link and thumbnail. Anchor the search with lat and lon, or bbox, in params."],
  ["duckduckgo_shopping", "duckduckgoShopping", "q", "DuckDuckGo Shopping product results: title, link, store, price, rating and reviews."],
  ["duck_ai", "duckAi", "q", "Duck.ai, DuckDuckGo's AI chat: the answer to a prompt as text blocks with references. model in params picks the model; continue with subsequent_request_token."],
  ["brave", "brave", "q", "Brave Search web results: organic results, ads, news, videos, discussions, local results and knowledge graph."],
  ["brave_ai_mode", "braveAiMode", "q", "Brave's AI answer to a query: Markdown and text blocks with references and the web results behind them."],
  ["brave_images", "braveImages", "q", "Brave Images results: titles, links, sources, thumbnails and original images with their sizes."],
  ["brave_news", "braveNews", "q", "Brave News results for a query, by country, language and date (tf)."],
  ["brave_videos", "braveVideos", "q", "Brave Videos results: titles, links, channels, durations, dates, views and thumbnails."],
  ["search_index", "searchIndex", "q", "SerpApi's own search index of web pages, places and products, built for LLMs and in preview. type in params picks web, place, product, video or publication results; mode deep widens recall."],
  ["yahoo", "yahoo", "p", "Yahoo web search."],
  ["yahoo_images", "yahooImages", "p", "Yahoo! Images results: title, thumbnail, original image, source and size."],
  ["yahoo_videos", "yahooVideos", "p", "Yahoo! Videos results: title, thumbnail, link, source, duration and date."],
  ["yahoo_finance", "yahooFinance", "q", "A Yahoo! Finance quote page: price, chart, key statistics, earnings and analyst insights. query is a symbol such as AAPL, for a stock, ETF, index, fund, currency or cryptocurrency."],
  ["yahoo_trends", "yahooTrends", "next_page_token", "Yahoo! Trends: the topics trending on Yahoo! now, with rank, description, category and related articles. It takes no search text: query is only the next_page_token of a previous page."],
  ["yandex", "yandex", "text", "Yandex web search."],
  ["yandex_images", "yandexImages", "text", "Yandex Images results: title, snippet, thumbnail, original image, size and link. A url in params makes it a reverse image search."],
  ["yandex_videos", "yandexVideos", "text", "Yandex Videos results: title, description, thumbnail, date, views and preview."],
  ["baidu", "baidu", "q", "Baidu web search."],
  ["baidu_news", "baiduNews", "q", "Baidu News results for a query, with top searches and related searches."],
  ["baidu_maps", "baiduMaps", "q", "Baidu Maps places, in China and elsewhere: title, address, rating, reviews, price, hours, phone and coordinates. Set the city with c, or search near lat and lon, in params."],
  ["naver", "naver", "query", "Naver web search."],
  ["naver_ai_overview", "naverAiOverview", "query", "Naver's AI Briefing for a query: text blocks, media and references."],
  ["naver_ai_mode", "naverAiMode", "query", "Naver's AI Tab answer to a question: Markdown, text blocks, media and references. Continue with subsequent_request_token in params."],
  ["naver_knowledge_in", "naverKnowledgeIn", "query", "Naver Knowledge iN questions and answers: titles, links, answers, answerers and dates."],
  ["naver_maps", "naverMaps", "query", "Naver Maps places: name, category, rating, reviews, address, phone and whether it is open."],
  ["youtube", "youtube", "search_query", "YouTube video search."],
  ["youtube_video", "youtubeVideo", "v", "One YouTube video's page. v is the video ID, from youtube results or a watch?v=<id> URL. Returns title, description and related videos."],
  ["youtube_video_transcript", "youtubeVideoTranscript", "v", "The transcript of one YouTube video. v is the video ID, from youtube results or a watch?v=<id> URL. language_code in params picks the language."],
  ["youtube_channel", "youtubeChannel", "channel_id", "One YouTube channel's videos, shorts, streams, playlists or posts. channel_id is the handle in a youtube.com/@<handle> URL, or the channel's UC... ID. tab in params picks the list."],
  ["youtube_music", "youtubeMusic", "q", "YouTube Music results: songs, videos, albums, artists, playlists, podcasts, episodes and profiles. filter in params narrows them to one kind: songs, videos, albums, artists, community_playlists, featured_playlists, podcasts, episodes or profiles."],
  ["amazon", "amazon", "k", "Amazon product search (set amazon_domain)."],
  ["amazon_product", "amazonProduct", "asin", "One Amazon product page. asin comes from amazon results. Returns title, price, description and more; set amazon_domain in params for another country's store."],
  ["amazon_autocomplete", "amazonAutocomplete", "k", "Amazon search suggestions for a partial query, on any Amazon domain."],
  ["amazon_fresh", "amazonFresh", "k", "Amazon Fresh grocery results: products with prices, ratings and delivery information. Needs delivery_zip in params, since stock and prices depend on the address."],
  ["amazon_pharmacy", "amazonPharmacy", "k", "Amazon Pharmacy medication results for a drug name such as Levothyroxine, with filters, sorting and pagination."],
  ["amazon_pharmacy_product", "amazonPharmacyProduct", "asin", "One medication's page on Amazon Pharmacy. asin comes from amazon_pharmacy results. Returns the forms and strengths it is sold in, each with a page of its own, and retail, Prime and estimated insurance prices by supply; delivery_zip in params adds delivery."],
  ["amazon_promotion", "amazonPromotion", "promotion_id", "One Amazon promotion page. promotion_id is the ID in a /promotion/psp/<id> URL on Amazon. Returns title, savings, schedule, terms and how to claim; include_products in params adds the qualifying products."],
  ["amazon_profile", "amazonProfile", "profile_id", "An Amazon reviewer's profile. profile_id is the ID in a /gp/profile/<id> URL on Amazon; amazon_product reviews give it in serpapi_amazon_profile_link. Returns name, bio and recent reviews."],
  ["walmart", "walmart", "query", "Walmart product search."],
  ["walmart_product", "walmartProduct", "product_id", "One Walmart product page. product_id comes from walmart results (us_item_id also works). Returns title, description, prices, manufacturer and reviews."],
  ["walmart_product_reviews", "walmartProductReviews", "product_id", "Ratings and reviews of one Walmart product. product_id here is the us_item_id from walmart or walmart_product results."],
  ["walmart_product_sellers", "walmartProductSellers", "product_id", "The sellers offering one Walmart product, with their offers. product_id here is the us_item_id from walmart or walmart_product results. Needs store_id in params."],
  ["walmart_seller", "walmartSeller", "catalog_seller_id", "One Walmart marketplace seller. catalog_seller_id comes from walmart, walmart_product or walmart_product_sellers results (not their seller_id). Returns details, ratings, contact information and the seller's products."],
  ["ebay", "ebay", "_nkw", "eBay listings search."],
  ["ebay_product", "ebayProduct", "product_id", "One eBay listing. product_id is the number in an ebay.com/itm/<id> link from ebay results. Returns specifications, prices, ratings and reviews."],
  ["ebay_product_reviews", "ebayProductReviews", "catalog_id", "Reviews of one eBay catalog product. catalog_id is epid in ebay results, or product_results.catalog_id from ebay_product. Returns ratings, aspects and reviews."],
  ["ebay_seller", "ebaySeller", "seller_id", "One eBay seller. seller_id is the username in ebay or ebay_product results. Needs type in params: user or store. Returns seller information, items for sale, ratings and reviews."],
  ["home_depot", "homeDepot", "q", "Home Depot product search."],
  ["home_depot_product", "homeDepotProduct", "product_id", "One Home Depot product page. product_id comes from home_depot results (the Internet # on the page). Returns title, description, prices, UPC and model number."],
  ["home_depot_product_reviews", "homeDepotProductReviews", "product_id", "Reviews of one Home Depot product. product_id comes from home_depot results (US only). Returns each review's title, text, rating, reviewer and date."],
  ["target", "target", "q", "Target product results: prices, deals, ratings, reviews and pickup, delivery and shipping availability. store_id or delivery_zip in params localize them."],
  ["target_product", "targetProduct", "tcin", "One Target product page. tcin comes from target results, or the number after A- at the end of a target.com product URL. Returns price, deals, variations, specifications and reviews."],
  ["best_buy", "bestBuy", "q", "Best Buy product results: prices, deals, savings, ratings, reviews and open-box options, with filters."],
  ["flipkart", "flipkart", "q", "Flipkart product results from India: prices, discounts, ratings, reviews, offers and delivery dates. delivery_zip in params sets where to deliver."],
  ["flipkart_product", "flipkartProduct", "product_id", "One Flipkart product page. product_id comes from flipkart results (the pid in a product URL), or is a book's ISBN. Returns price, offers, specifications, seller, variants and reviews."],
  ["tiktok_shop", "tiktokShop", "q", "TikTok Shop product results: prices, discounts, ratings, reviews, units sold and sellers."],
  ["trader_joes", "traderJoes", "q", "Trader Joe's product results: titles, prices, sizes, categories and images."],
  ["trader_joes_product", "traderJoesProduct", "product_id", "One Trader Joe's product page. product_id is the number at the end of a traderjoes.com product URL, such as 080794. Returns price, availability, ingredients and nutrition facts."],
  ["barnes_and_noble", "barnesAndNoble", "q", "Barnes & Noble results: books, eBooks, music and toys by title, author, keyword or ISBN, with prices and filters."],
  ["autozone", "autozone", "q", "AutoZone parts results: part numbers, brands, ratings, vehicle fitment and in-store pickup availability. vehicle_year, vehicle_make and vehicle_model in params check fit."],
  ["autozone_product", "autozoneProduct", "product_id", "One AutoZone product page. product_id is the number at the end of an autozone.com product URL. Returns brand, part number, specifications, reviews and in-store pickup availability."],
  ["oreilly_auto_parts", "oreillyAutoParts", "q", "O'Reilly Auto Parts results: part numbers, prices, core deposits, deals, ratings and store availability, for any vehicle."],
  ["oreilly_auto_parts_product", "oreillyAutoPartsProduct", "product_id", "One O'Reilly Auto Parts product page. product_id comes from oreilly_auto_parts results, such as BSG0-SC1001. Returns prices, core deposits, deals, specifications and store availability."],
  ["napa", "napa", "q", "NAPA Auto Parts results by part name, brand or part number: store prices, sales, core deposits, ratings and pickup or delivery availability."],
  ["advance_auto_parts", "advanceAutoParts", "q", "Advance Auto Parts results by part name, brand, part number or vehicle with a part: store prices, sales and clearance, core deposits, ratings, warranties and pickup or delivery availability. store_id in params picks the store."],
  ["doordash", "doordash", "q", "DoorDash results around a delivery address: restaurants and stores with ratings, delivery times and fees, plus dishes and products. Needs address in params (US, Canada, Australia or New Zealand)."],
  ["doordash_store", "doordashStore", "store_id", "One DoorDash store. store_id comes from doordash results. Returns a restaurant's menus with dishes and prices, or a shop's aisles and products, with rating, hours and address."],
  ["apple_app_store", "appleAppStore", "term", "Apple App Store app search."],
  ["apple_product", "appleProduct", "product_id", "One App Store app's page. product_id comes from apple_app_store results, or the number after id in an apps.apple.com URL. Returns price, version, description, privacy details and in-app purchases."],
  ["apple_reviews", "appleReviews", "product_id", "User reviews of one App Store app. product_id comes from apple_app_store results, or the number after id in an apps.apple.com URL. Returns each review's title, text, rating and date."],
  ["apple_top_charts", "appleTopCharts", "chart", "App Store top charts: the top free or top paid apps for iPhone, iPad, Mac, Vision Pro, Watch or TV. query is top-free (the default) or top-paid; platform, category_id and country in params pick the device, the category and the store."],
  ["apple_maps", "appleMaps", "query", "Apple Maps place results: business name, address, phone number, website and opening hours."],
  ["apple_maps_places", "appleMapsPlaces", "muid", "Apple Maps places by ID. muid is a place's ID in apple_maps results; up to 50 can be given, separated by commas. Returns name, address, phone number, website and opening hours."],
  ["chrome_web_store", "chromeWebStore", "q", "Chrome Web Store results: extensions and themes with ratings, reviews, user counts and categories."],
  ["yelp", "yelp", "find_desc", "Yelp business search; set find_loc for the location."],
  ["yelp_place", "yelpPlace", "place_id", "One Yelp business page in detail. place_id comes from yelp results; either of a place's two IDs works."],
  ["yelp_reviews", "yelpReviews", "place_id", "Reviews of one Yelp business. place_id comes from yelp results and must be the ID that looks like ED7A7vDdg8yLNKJTSVHHmg, not the name slug. Returns reviewer, rating, date, comment and owner replies."],
  ["bbb", "bbb", "q", "Better Business Bureau results for a business name or category: BBB rating, accreditation, categories, address and phone. Set location in params."],
  ["facebook_profile", "facebookProfile", "profile_id", "Public Facebook profile data. profile_id is the last part of a facebook.com/<id> URL, such as Meta, or the number in a profile.php?id=<number> URL. Returns name, category, followers, contact details, hours, links and photos."],
  ["facebook_marketplace", "facebookMarketplace", "q", "Facebook Marketplace listings around a place: prices, locations, photos and sellers. Needs location, or lat and lon, in params. category in params works in place of a query."],
  ["meta_ad_library", "metaAdLibrary", "q", "Meta Ad Library: ads shown on Facebook, Instagram, Messenger and Threads, by keyword, with their dates, texts, media and spend. For one advertiser's ads, set page_id in params."],
  ["linkedin_ad_library", "linkedinAdLibrary", "q", "LinkedIn Ad Library: ads shown on LinkedIn, by keyword, with their advertisers, formats, texts and images. advertiser in params limits them to one company and works without a query; payer, country and dates filter them too."],
  ["instagram_profile", "instagramProfile", "profile_id", "A public Instagram profile. profile_id is the username in an instagram.com/<username> URL. Returns bio, follower and following counts, and posts."],
  ["instagram_popular", "instagramPopular", "keyword", "Popular Instagram posts for a keyword: reels with captions, view counts and creators, plus related keywords."],
  ["tiktok_discover", "tiktokDiscover", "q", "A TikTok Discover page's videos, with views, likes, comments, shares, authors, music and hashtags. query is the page's keyword: the last part of a tiktok.com/discover/<keyword> URL."],
  ["pinterest", "pinterest", "q", "Pinterest results: pins with titles, images, links and pinners, plus videos, products, boards and profiles. type in params picks the kind."],
  ["tripadvisor", "tripadvisor", "q", "Tripadvisor search."],
  ["tripadvisor_place", "tripadvisorPlace", "place_id", "One Tripadvisor place in full, such as a hotel, restaurant or attraction. place_id comes from tripadvisor results."],
  ["tripadvisor_reviews", "tripadvisorReviews", "place_id", "Reviews of one Tripadvisor place. place_id comes from tripadvisor results. Filter by rating, month or type_of_visit, and page with offset, in params."],
  ["open_table_reviews", "openTableReviews", "rid", "OpenTable reviews of one restaurant. rid is the path of the restaurant's opentable.com URL, such as r/central-park-boathouse-new-york-2. Returns each review's text, rating and dining date, and a ratings summary."],
  ["airbnb", "airbnb", "q", "Airbnb stays for a destination: prices for your dates, ratings, reviews, photos and locations. Set check_in_date and check_out_date in params, and the guests as adults, children, infants and pets."],
  ["booking", "booking", "q", "Booking.com hotels and places to stay for a destination: prices for your dates, review scores, deals and locations. Set check_in_date and check_out_date in params."],
  ["expedia_hotels", "expediaHotels", "q", "Expedia hotels and vacation rentals for a destination: prices for your dates, ratings, reviews and photos. Set check_in_date and check_out_date in params; region_id pins the exact destination."],
  ["expedia_flights", "expediaFlights", null, "Expedia flights, one way or round trip: flights, layovers, durations, airlines, prices and fares. Needs departure_id and arrival_id (IATA codes such as JFK or NYC) and outbound_date, and either return_date for a round trip or type 2 for one way."],
  ["omio", "omio", null, "Omio train, bus, flight and ferry journeys between two places: times, durations, transfers and prices. Needs departure_id and arrival_id (Omio place IDs, such as 376217 for Berlin) and outbound_date."],
  ["flightradar24", "flightradar24", "airport", "Live flights from Flightradar24: flight numbers, callsigns, routes, aircraft and positions. query is an IATA airport code such as LHR. For an area or one flight, leave query out and set map_bounds or a flight filter in params."],
  ["zillow", "zillow", "region_id", "Zillow property listings for sale, for rent or sold, with prices. query is a Zillow region ID: the number before _rid in a zillow.com search URL, such as 10221 for Austin. map_bounds in params works instead."],
  ["realtor", "realtor", "q", "Realtor.com property listings for sale, for rent or sold, with prices, beds, baths, square feet and addresses. query is a place, as typed in Realtor.com's search box: a city, neighborhood, ZIP code, county or state, such as Austin, TX. status_type in params picks sale (the default), rent or sold."],
  ["realtor_property", "realtorProperty", "property_id", "One property's page on Realtor.com. property_id comes from realtor results, or is the number after M at the end of the page's URL, without its dash. Returns price, home facts, photos, price and tax history, schools, environmental risk and the property's other listings; listing_id in params picks one of those."],
  ["eventbrite", "eventbrite", "q", "Eventbrite events in a city or online: dates, venues, ticket prices and categories. Needs location in params, or online set to true."],
  ["indeed_jobs", "indeedJobs", "q", "Indeed job postings: titles, companies, locations, salaries, job types and benefits. Set the place with l in params."],
  ["glassdoor_jobs", "glassdoorJobs", "q", "Glassdoor job listings: titles, companies, ratings, locations, salaries and skills. Set location in params."],
  ["glassdoor_companies", "glassdoorCompanies", "q", "Glassdoor companies by name: ratings by category, review, salary and job counts, size and industry. Gives the employer_id that glassdoor_reviews takes."],
  ["glassdoor_reviews", "glassdoorReviews", "employer_id", "Employee reviews of one company on Glassdoor. employer_id comes from glassdoor_companies results, or is the number after E in a Glassdoor company URL. Returns ratings, pros, cons and advice to management."],
  ["upwork_jobs", "upworkJobs", "q", "Upwork freelance jobs: budgets, hourly rates, experience levels and skills, with filters."],
  ["upwork_job_details", "upworkJobDetails", "job_id", "One Upwork job in full. job_id comes from upwork_jobs results. Returns description, budget, skills, activity, client information and similar jobs."],
  ["upwork_talent", "upworkTalent", "q", "Upwork freelancers and agencies: hourly rates, Job Success Scores, earnings and skills."],
  ["upwork_freelancer", "upworkFreelancer", "freelancer_id", "One Upwork freelancer's profile. freelancer_id comes from upwork_talent results. Returns title, hourly rate, Job Success Score, skills and work history with client feedback."],
  ["crunchbase_profile", "crunchbaseProfile", "profile_id", "A Crunchbase organization profile. profile_id is the case-sensitive name in a crunchbase.com/organization/<name> URL, such as openai. Returns description, industries, funding, key people and technology."],
];

const row = (engine: string) => engines.find(([id]) => id === engine);

// null: the engine takes no single query. undefined: the table has no row for it.
export const queryKey = (engine: string) => row(engine)?.[2];

// What the table says of an engine. engines.describe gives it for one the catalog does not list.
export const tableEntry = (engine: string) => {
  const listed = row(engine);
  if (listed === undefined) return undefined;
  const [, tool, queryParameter, description] = listed;
  return { tool, queryParameter, description };
};

// Unlike browsing or multi-parameter engines, these lookups always need a specific target.
const requiresTarget = new Set(["google_lens", "facebook_profile", "open_table_reviews"]);
export const isQuery = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

export type SearchInput = { engine?: string; query?: string; params?: Record<string, unknown> };

// Both dedicated tools and search use this path. Only a nonblank query for an unlisted engine needs the catalog.
export const searchParameters = async (input: SearchInput, unlisted: (engine: string) => Promise<string>): Promise<Record<string, unknown>> => {
  const { query, params = {} } = input;
  const named = [input.engine, params.engine].find((id): id is string => typeof id === "string" && id.trim() !== "");
  const engine = named === undefined ? "google_light" : engineId(named);
  const listed = tableEntry(engine);
  const key = listed?.queryParameter;
  if (query !== undefined && listed?.queryParameter === null) {
    throw new Error(`The ${engine} engine takes no single query. Leave query out and pass its parameters in params. Its description: "${listed.description}"`);
  }
  if (isQuery(query)) {
    const parameter = key ?? (await unlisted(engine));
    return { ...params, engine, [parameter]: query };
  }

  // A blank query may fall back to a native value, including a numeric profile ID.
  const native = key ? params[key] : undefined;
  if (!isQuery(native) && typeof native !== "number") {
    if (requiresTarget.has(engine)) throw new Error(`The ${engine} engine needs a nonblank query or params.${key}.`);
    if (query !== undefined) throw new Error("query is blank. Pass a search value or leave query out to use the engine's own parameters.");
  }
  return { ...params, engine };
};

// A search that is still running keeps its metadata: its ID is all it has. So does one whose
// status a json_restrictor left out, which cannot be told from it.
const metadata = ["search_metadata", "search_parameters", "search_information", "pagination", "serpapi_pagination"];
export const withoutMetadata = (result: unknown) => {
  if (!isRecord(result)) return result;
  if (isRecord(result.search_metadata) && result.search_metadata.status !== "Success") return result;
  return Object.fromEntries(Object.entries(result).filter(([key]) => !metadata.includes(key)));
};
