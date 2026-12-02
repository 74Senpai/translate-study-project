const CONFIG = {
  API_BASE_URL: "https://api.deeptranslate.org/api/v1",
  APP_URL: "https://deeptranslate.org/",
  VIETNAMESE_REGEX:
    /[àáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ\u0300-\u036f\u1E00-\u1EFF]/i,
};
CONFIG.API_URL = CONFIG.API_BASE_URL + "/translate";
CONFIG.AUTH_ME_URL = CONFIG.API_BASE_URL + "/auth/me";
