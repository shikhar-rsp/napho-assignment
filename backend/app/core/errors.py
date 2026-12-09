class DomainError(Exception):
    def __init__(self, status_code: int, code: str, message: str, *, current_version: int | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.current_version = current_version
